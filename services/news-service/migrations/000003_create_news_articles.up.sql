CREATE TABLE IF NOT EXISTS news_articles (
    id VARCHAR(64) PRIMARY KEY,
    title TEXT NOT NULL,
    summary TEXT,
    content TEXT,
    url TEXT,
    source_id VARCHAR(64),
    author_id VARCHAR(64),
    language VARCHAR(16),
    country_code VARCHAR(3),
    sentiment DOUBLE PRECISION DEFAULT 0,
    published_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS article_topics (
    article_id VARCHAR(64) NOT NULL REFERENCES news_articles(id) ON DELETE CASCADE,
    topic VARCHAR(100) NOT NULL,
    PRIMARY KEY (article_id, topic)
);
