//! Integration tests for migrations 0001 and 0002: tables, FTS5 behavior and cascade rules.

use std::time::Instant;

use sqlx::sqlite::SqlitePoolOptions;
use sqlx::SqlitePool;

const INIT_SQL: &str = include_str!("../../src/data/migrations/0001_init.sql");
const MVP_SQL: &str = include_str!("../../src/data/migrations/0002_mvp.sql");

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

/// Pool with only migration 1, to test the upgrade to migration 2.
async fn init_pool() -> SqlitePool {
    let pool = empty_pool().await;
    run_migration(&pool, "0001_init.sql", INIT_SQL).await;
    pool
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
async fn init_migration_creates_tables() {
    let pool = memory_pool().await;
    let rows: Vec<(String,)> = sqlx::query_as(
        "SELECT name FROM sqlite_master WHERE type = 'table' \
         AND name IN ('board', 'card', 'placement', 'card_fts') ORDER BY name",
    )
    .fetch_all(&pool)
    .await
    .expect("list tables");
    let names: Vec<String> = rows.into_iter().map(|row| row.0).collect();
    assert_eq!(names, vec!["board", "card", "card_fts", "placement"]);
}

#[tokio::test]
async fn fts_finds_card_by_prefix_and_follows_updates() {
    let pool = memory_pool().await;
    insert_card(&pool, "c1", "Refactor invoice service").await;
    assert_eq!(search_ids(&pool, "\"invoi\"*", 100).await, vec!["c1"]);
    sqlx::query("UPDATE card SET body_md = 'Fix login' WHERE id = 'c1'")
        .execute(&pool)
        .await
        .expect("update card");
    assert!(search_ids(&pool, "\"invoi\"*", 100).await.is_empty());
    assert_eq!(search_ids(&pool, "\"logi\"*", 100).await, vec!["c1"]);
}

#[tokio::test]
async fn deleting_board_removes_placements_not_cards() {
    let pool = memory_pool().await;
    insert_board(&pool, "b1").await;
    insert_card(&pool, "c1", "Body").await;
    sqlx::query("INSERT INTO placement (id, board_id, card_id, x, y) VALUES ('p1', 'b1', 'c1', 0, 0)")
        .execute(&pool)
        .await
        .expect("insert placement");
    sqlx::query("DELETE FROM board WHERE id = 'b1'")
        .execute(&pool)
        .await
        .expect("delete board");
    assert_eq!(count(&pool, "placement").await, 0);
    assert_eq!(count(&pool, "card").await, 1);
}

#[tokio::test]
#[ignore]
async fn fts_search_50k_cards_under_100ms() {
    let pool = memory_pool().await;
    let mut tx = pool.begin().await.expect("begin transaction");
    for i in 0..50_000u32 {
        let body = format!("Card {i} about invoice {} and login {}", i % 97, i % 13);
        sqlx::query("INSERT INTO card (id, body_doc, body_md, created_at, updated_at) VALUES (?, '{}', ?, '2025-01-01T00:00:00Z', '2025-01-01T00:00:00Z')")
            .bind(format!("card-{i}"))
            .bind(body)
            .execute(&mut *tx)
            .await
            .expect("insert card");
    }
    tx.commit().await.expect("commit");
    let mut durations_ms: Vec<u128> = Vec::new();
    for _ in 0..10 {
        let started = Instant::now();
        // Same SQL as src/data/sqlite/search-service.ts (join, archived filter, ORDER BY rank).
        let hits = search_ids(&pool, "\"invoice\"* \"login\"*", 20).await;
        durations_ms.push(started.elapsed().as_millis());
        assert!(hits.len() <= 20);
    }
    durations_ms.sort();
    let median = durations_ms[5];
    println!("median of 10 searches on 50000 cards: {median} ms");
    assert!(median < 100, "median search time {median} ms is not under 100 ms");
}

#[tokio::test]
async fn mvp_migration_creates_tables() {
    let pool = memory_pool().await;
    let rows: Vec<(String,)> = sqlx::query_as(
        "SELECT name FROM sqlite_master WHERE type = 'table' \
         AND name IN ('frame', 'tag', 'card_tag', 'comment', 'card_revision', 'card_link')",
    )
    .fetch_all(&pool)
    .await
    .expect("list tables");
    assert_eq!(rows.len(), 6, "migration 2 must create the 6 mvp tables");
    let columns: Vec<(String,)> =
        sqlx::query_as("SELECT name FROM pragma_table_info('placement') WHERE name = 'frame_id'")
            .fetch_all(&pool)
            .await
            .expect("list placement columns");
    assert_eq!(columns.len(), 1, "placement must gain a frame_id column");
}

#[tokio::test]
async fn fts_follows_tags_and_comments() {
    let pool = memory_pool().await;
    insert_card(&pool, "c1", "Plain text").await;
    sqlx::query("INSERT INTO tag (id, name, color, created_at) VALUES ('t1', 'backend', 'blue', '2025-01-01T00:00:00Z')")
        .execute(&pool).await.expect("insert tag");
    sqlx::query("INSERT INTO card_tag (card_id, tag_id) VALUES ('c1', 't1')")
        .execute(&pool).await.expect("insert card tag");
    assert_eq!(search_ids(&pool, "\"backe\"*", 10).await, vec!["c1"]);
    sqlx::query("UPDATE tag SET name = 'server' WHERE id = 't1'")
        .execute(&pool).await.expect("rename tag");
    assert!(search_ids(&pool, "\"backe\"*", 10).await.is_empty());
    assert_eq!(search_ids(&pool, "\"serv\"*", 10).await, vec!["c1"]);
    sqlx::query("DELETE FROM card_tag WHERE card_id = 'c1' AND tag_id = 't1'")
        .execute(&pool).await.expect("delete card tag");
    assert!(search_ids(&pool, "\"serv\"*", 10).await.is_empty());
    sqlx::query("INSERT INTO comment (id, card_id, body, created_at) VALUES ('m1', 'c1', 'zebra case', '2025-01-01T00:00:00Z')")
        .execute(&pool).await.expect("insert comment");
    assert_eq!(search_ids(&pool, "\"zebr\"*", 10).await, vec!["c1"]);
    sqlx::query("DELETE FROM comment WHERE id = 'm1'")
        .execute(&pool).await.expect("delete comment");
    assert!(search_ids(&pool, "\"zebr\"*", 10).await.is_empty());
}

#[tokio::test]
async fn deleting_frame_keeps_placements() {
    let pool = memory_pool().await;
    insert_board(&pool, "b1").await;
    insert_card(&pool, "c1", "Body").await;
    insert_frame(&pool, "f1", "b1").await;
    sqlx::query("INSERT INTO placement (id, board_id, card_id, frame_id, x, y) VALUES ('p1', 'b1', 'c1', 'f1', 0, 0)")
        .execute(&pool)
        .await
        .expect("insert placement");
    sqlx::query("DELETE FROM frame WHERE id = 'f1'")
        .execute(&pool)
        .await
        .expect("delete frame");
    let placement: (Option<String>,) = sqlx::query_as("SELECT frame_id FROM placement WHERE id = 'p1'")
        .fetch_one(&pool)
        .await
        .expect("fetch placement");
    assert_eq!(placement.0, None, "placement must survive with frame_id NULL");
}

#[tokio::test]
async fn existing_cards_are_indexed_after_migration_2() {
    let pool = init_pool().await;
    insert_card(&pool, "c1", "Plain text").await;
    run_migration(&pool, "0002_mvp.sql", MVP_SQL).await;
    assert_eq!(search_ids(&pool, "\"plain\"*", 10).await, vec!["c1"]);
}
