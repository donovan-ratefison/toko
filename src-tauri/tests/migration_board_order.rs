//! Integration test for migration 0004 (board order): existing boards keep their order.

use sqlx::sqlite::SqlitePoolOptions;

const INIT_SQL: &str = include_str!("../../src/data/migrations/0001_init.sql");
const MVP_SQL: &str = include_str!("../../src/data/migrations/0002_mvp.sql");
const FEEDBACK_SQL: &str = include_str!("../../src/data/migrations/0003_feedback.sql");
const BOARD_ORDER_SQL: &str = include_str!("../../src/data/migrations/0004_board_order.sql");

#[tokio::test]
async fn existing_boards_keep_inbox_first_then_creation_order() {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("connect to in-memory sqlite");
    for sql in [INIT_SQL, MVP_SQL, FEEDBACK_SQL] {
        sqlx::raw_sql(sql).execute(&pool).await.expect("run migrations 1 to 3");
    }
    for (id, is_inbox, created_at) in [("b2", 0, "2026-01-02"), ("inbox", 1, "2026-01-03"), ("b1", 0, "2026-01-01")] {
        sqlx::query("INSERT INTO board (id, name, is_inbox, created_at) VALUES (?, ?, ?, ?)")
            .bind(id)
            .bind(id)
            .bind(is_inbox)
            .bind(created_at)
            .execute(&pool)
            .await
            .expect("insert board");
    }
    sqlx::raw_sql(BOARD_ORDER_SQL).execute(&pool).await.expect("run migration 4");
    let rows: Vec<(String, i64)> = sqlx::query_as("SELECT id, sort_index FROM board ORDER BY sort_index")
        .fetch_all(&pool)
        .await
        .expect("read board order");
    assert_eq!(rows, vec![("inbox".to_string(), 0), ("b1".to_string(), 1), ("b2".to_string(), 2)]);
}
