package schema

import (
	_ "embed"
	"strings"

	"github.com/jmoiron/sqlx"
)

//go:embed ensure.sql
var ensureSQL string

func Ensure(db *sqlx.DB) error {
	if db == nil {
		return nil
	}
	for _, part := range strings.Split(ensureSQL, ";") {
		stmt := strings.TrimSpace(part)
		if stmt == "" {
			continue
		}
		if _, err := db.Exec(stmt); err != nil {
			return err
		}
	}
	return nil
}
