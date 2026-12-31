CREATE TABLE IF NOT EXISTS sources (
    id UUID PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    source_type VARCHAR(50) NOT NULL,
    base_url VARCHAR(255),
    license_info TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS source_items (
    id UUID PRIMARY KEY,
    source_id UUID NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    external_id VARCHAR(255) NOT NULL,
    url TEXT,
    title TEXT NOT NULL,
    raw_metadata JSONB,
    published_at TIMESTAMP WITH TIME ZONE,
    collected_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_source_external_id UNIQUE (source_id, external_id)
);

CREATE TABLE IF NOT EXISTS threat_events (
    id UUID PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    event_type VARCHAR(100) NOT NULL,
    category VARCHAR(100),
    severity VARCHAR(50),
    confidence NUMERIC(5, 2),
    occurred_at TIMESTAMP WITH TIME ZONE,
    detected_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    country VARCHAR(100),
    location_details TEXT,
    status VARCHAR(50) DEFAULT 'active',
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_threat_events_occurred_at ON threat_events(occurred_at);

CREATE INDEX IF NOT EXISTS idx_threat_events_event_type ON threat_events(event_type);

CREATE INDEX IF NOT EXISTS idx_threat_events_country ON threat_events(country);

CREATE INDEX IF NOT EXISTS idx_threat_events_location ON threat_events(latitude, longitude);

CREATE TABLE IF NOT EXISTS threat_event_source_items (
    threat_event_id UUID NOT NULL REFERENCES threat_events(id) ON DELETE CASCADE,
    source_item_id UUID NOT NULL REFERENCES source_items(id) ON DELETE CASCADE,
    PRIMARY KEY (threat_event_id, source_item_id)
);

CREATE TABLE IF NOT EXISTS intelligence_entities (
    id UUID PRIMARY KEY,
    entity_type VARCHAR(50) NOT NULL,
    value TEXT NOT NULL,
    normalized_value TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_intelligence_entities_type_norm UNIQUE (entity_type, normalized_value)
);

CREATE INDEX IF NOT EXISTS idx_intelligence_entities_type ON intelligence_entities(entity_type);

CREATE INDEX IF NOT EXISTS idx_intelligence_entities_normalized_val ON intelligence_entities(normalized_value);

CREATE TABLE IF NOT EXISTS threat_event_entities (
    threat_event_id UUID NOT NULL REFERENCES threat_events(id) ON DELETE CASCADE,
    entity_id UUID NOT NULL REFERENCES intelligence_entities(id) ON DELETE CASCADE,
    confidence VARCHAR(50) NOT NULL,
    extraction_method VARCHAR(50) NOT NULL,
    source_field VARCHAR(100),
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (threat_event_id, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_threat_event_entities_entity_id ON threat_event_entities(entity_id);

CREATE INDEX IF NOT EXISTS idx_threat_event_entities_threat_event_id ON threat_event_entities(threat_event_id);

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
