//! Integration tests for migration 0003 (feedback): revision parent chain and card deletion.

use sqlx::sqlite::SqlitePoolOptions;
use sqlx::SqlitePool;

const INIT_SQL: &str = include_str!("../../src/data/migrations/0001_init.sql");
const MVP_SQL: &str = include_str!("../../src/data/migrations/0002_mvp.sql");
const FEEDBACK_SQL: &str = include_str!("../../src/data/migrations/0003_feedback.sql");

async fn empty_pool() -> SqlitePool {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("connect to in-memory sqlite");
    sqlx::raw_sql("PRAGMA foreign_keys = ON")
        .execute(&pool)
        .await
        .expect("enable foreign keys");
    pool
}

async fn run_migration(pool: &SqlitePool, name: &str, sql: &str) {
    sqlx::raw_sql(sql)
        .execute(pool)
        .await
        .unwrap_or_else(|error| panic!("run migration {name}: {error}"));
}

/// Pool with migration 1 then migration 2, like the application pool.
async fn memory_pool() -> SqlitePool {
    let pool = empty_pool().await;
    run_migration(&pool, "0001_init.sql", INIT_SQL).await;
    run_migration(&pool, "0002_mvp.sql", MVP_SQL).await;
    pool
}

async fn insert_revision(pool: &SqlitePool, id: &str, card_id: &str, created_at: &str) {
    sqlx::query(
        "INSERT INTO card_revision (id, card_id, title, body_doc, body_md, source, created_at) \
         VALUES (?, ?, '', '{}', '', 'manual', ?)",
    )
    .bind(id)
    .bind(card_id)
    .bind(created_at)
    .execute(pool)
    .await
    .expect("insert revision");
}

async fn parent_of(pool: &SqlitePool, id: &str) -> Option<String> {
    let row: (Option<String>,) = sqlx::query_as("SELECT parent_id FROM card_revision WHERE id = ?")
        .bind(id)
        .fetch_one(pool)
        .await
        .expect("fetch revision parent");
    row.0
}

async fn insert_card(pool: &SqlitePool, id: &str, body_md: &str) {
    sqlx::query("INSERT INTO card (id, body_doc, body_md, created_at, updated_at) VALUES (?, '{}', ?, '2025-01-01T00:00:00Z', '2025-01-01T00:00:00Z')")
        .bind(id)
        .bind(body_md)
        .execute(pool)
        .await
        .expect("insert card");
}

async fn insert_board(pool: &SqlitePool, id: &str) {
    sqlx::query("INSERT INTO board (id, name, created_at) VALUES (?, 'Board', '2025-01-01T00:00:00Z')")
        .bind(id)
        .execute(pool)
        .await
        .expect("insert board");
}

async fn insert_frame(pool: &SqlitePool, id: &str, board_id: &str) {
    sqlx::query("INSERT INTO frame (id, board_id, title, x, y, w, h, created_at) VALUES (?, ?, 'Frame', 0, 0, 300, 200, '2025-01-01T00:00:00Z')")
        .bind(id)
        .bind(board_id)
        .execute(pool)
        .await
        .expect("insert frame");
}

async fn count(pool: &SqlitePool, table: &str) -> i64 {
    let (total,): (i64,) = sqlx::query_as(&format!("SELECT COUNT(*) FROM {table}"))
        .fetch_one(pool)
        .await
        .expect("count rows");
    total
}

async fn search_ids(pool: &SqlitePool, match_query: &str, limit: i64) -> Vec<String> {
    let rows: Vec<(String,)> = sqlx::query_as(
        "SELECT card.id FROM card_fts JOIN card ON card.rowid = card_fts.rowid \
         WHERE card_fts MATCH ? AND card.archived_at IS NULL ORDER BY rank LIMIT ?",
    )
    .bind(match_query)
    .bind(limit)
    .fetch_all(pool)
    .await
    .expect("search cards");
    rows.into_iter().map(|row| row.0).collect()
}

#[tokio::test]
async fn feedback_migration_adds_revision_parent() {
    let pool = memory_pool().await;
    run_migration(&pool, "0003_feedback.sql", FEEDBACK_SQL).await;
    let columns: Vec<(String,)> =
        sqlx::query_as("SELECT name FROM pragma_table_info('card_revision') WHERE name = 'parent_id'")
            .fetch_all(&pool)
            .await
            .expect("list card_revision columns");
    assert_eq!(columns.len(), 1, "card_revision must gain a parent_id column");
}

#[tokio::test]
async fn existing_revisions_are_chained_after_migration_3() {
    let pool = memory_pool().await;
    insert_card(&pool, "c1", "Body").await;
    insert_revision(&pool, "r1", "c1", "2025-01-01T00:00:01Z").await;
    insert_revision(&pool, "r2", "c1", "2025-01-01T00:00:02Z").await;
    insert_revision(&pool, "r3", "c1", "2025-01-01T00:00:03Z").await;
    run_migration(&pool, "0003_feedback.sql", FEEDBACK_SQL).await;
    assert_eq!(parent_of(&pool, "r1").await, None);
    assert_eq!(parent_of(&pool, "r2").await, Some("r1".into()));
    assert_eq!(parent_of(&pool, "r3").await, Some("r2".into()));
}

#[tokio::test]
async fn deleting_a_card_removes_what_it_owns() {
    let pool = memory_pool().await;
    insert_board(&pool, "b1").await;
    insert_card(&pool, "c1", "Zebra body").await;
    insert_card(&pool, "c2", "Other body").await;
    insert_frame(&pool, "f1", "b1").await;
    sqlx::query("INSERT INTO placement (id, board_id, card_id, frame_id, x, y) VALUES ('p1', 'b1', 'c1', 'f1', 0, 0)")
        .execute(&pool)
        .await
        .expect("insert placement");
    sqlx::query("INSERT INTO tag (id, name, color, created_at) VALUES ('t1', 'backend', 'blue', '2025-01-01T00:00:00Z')")
        .execute(&pool)
        .await
        .expect("insert tag");
    sqlx::query("INSERT INTO card_tag (card_id, tag_id) VALUES ('c1', 't1')")
        .execute(&pool)
        .await
        .expect("insert card tag");
    sqlx::query("INSERT INTO comment (id, card_id, body, created_at) VALUES ('m1', 'c1', 'note', '2025-01-01T00:00:00Z')")
        .execute(&pool)
        .await
        .expect("insert comment");
    insert_revision(&pool, "r1", "c1", "2025-01-01T00:00:01Z").await;
    sqlx::query(
        "INSERT INTO card_link (id, from_card_id, to_card_id, relation, created_at) \
         VALUES ('l1', 'c1', 'c2', 'merged_from', '2025-01-01T00:00:00Z')",
    )
    .execute(&pool)
    .await
    .expect("insert link");
    sqlx::query("DELETE FROM card WHERE id = 'c1'")
        .execute(&pool)
        .await
        .expect("delete card");
    assert_eq!(count(&pool, "placement").await, 0);
    assert_eq!(count(&pool, "card_tag").await, 0);
    assert_eq!(count(&pool, "comment").await, 0);
    assert_eq!(count(&pool, "card_revision").await, 0);
    assert_eq!(count(&pool, "card_link").await, 0);
    let other: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM card WHERE id = 'c2'")
        .fetch_one(&pool)
        .await
        .expect("count other card");
    assert_eq!(other.0, 1, "the other card must stay");
    assert!(search_ids(&pool, "\"zebr\"*", 10).await.is_empty(), "card_fts must lose the deleted card");
}
