"""Check fresh installs and a populated v1 -> v2 upgrade with foreign keys enabled."""
from pathlib import Path
import sqlite3

MIGRATIONS = Path(__file__).resolve().parents[1] / 'apps/droply-desktop/src-tauri/migrations'


def run(populate_v1: bool) -> None:
    db = sqlite3.connect(':memory:')
    try:
        db.execute('PRAGMA foreign_keys = ON')
        db.executescript((MIGRATIONS / '001_init.sql').read_text(encoding='utf-8'))
        if populate_v1:
            db.execute("INSERT INTO accounts (id, platform, provider_user_id, display_name, created_at, updated_at) VALUES ('acc', 'instagram', 'u', 'Kreator', 1, 1)")
            db.execute("INSERT INTO posts (id, video_path, created_at, updated_at) VALUES ('post', 'test.mp4', 1, 1)")
            db.execute("INSERT INTO post_targets (id, post_id, account_id, platform, created_at, updated_at) VALUES ('job', 'post', 'acc', 'instagram', 1, 1)")
        db.commit()
        db.executescript((MIGRATIONS / '002_pro_v2.sql').read_text(encoding='utf-8'))
        assert db.execute('PRAGMA integrity_check').fetchone() == ('ok',)
        assert db.execute('PRAGMA foreign_key_check').fetchall() == []
        if populate_v1:
            assert db.execute("SELECT workspace_id FROM accounts WHERE id = 'acc'").fetchone() == ('ws_default',)
            assert db.execute("SELECT bytes_uploaded FROM post_targets WHERE id = 'job'").fetchone() == (0,)
            try:
                db.execute("UPDATE accounts SET workspace_id = 'missing' WHERE id = 'acc'")
            except sqlite3.IntegrityError:
                pass
            else:
                raise AssertionError('Missing workspace was accepted')
    finally:
        db.close()


if __name__ == '__main__':
    run(False)
    run(True)
    print('SQLite: fresh install and populated v1 upgrade passed.')
