package app

import (
	"fmt"
	"strings"
	"time"

	"berth/internal/pkg/config"

	"go.uber.org/zap"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func sqliteDSNWithImmediateTransactions(dsn string) string {
	if strings.Contains(dsn, "_txlock=") {
		return dsn
	}
	if strings.Contains(dsn, "?") {
		return dsn + "&_txlock=immediate"
	}
	return dsn + "?_txlock=immediate"
}

func OpenDatabase(cfg *config.Config, logger *zap.Logger, models ...any) (*gorm.DB, error) {
	logger.Info("initialising database connection",
		zap.String("driver", cfg.Database.Driver),
		zap.Bool("auto_migrate", cfg.Database.AutoMigrate))

	startTime := time.Now()

	var (
		db  *gorm.DB
		err error
	)
	switch cfg.Database.Driver {
	case "sqlite":
		db, err = gorm.Open(sqlite.Open(sqliteDSNWithImmediateTransactions(cfg.Database.DSN)), &gorm.Config{})
	case "postgres", "postgresql":
		db, err = gorm.Open(postgres.Open(cfg.Database.DSN), &gorm.Config{})
	case "mysql":
		db, err = gorm.Open(mysql.Open(cfg.Database.DSN), &gorm.Config{})
	default:
		return nil, fmt.Errorf("unsupported database driver: %s (supported: sqlite, postgres, mysql)", cfg.Database.Driver)
	}
	if err != nil {
		return nil, fmt.Errorf("failed to connect to database: %w", err)
	}

	sqlDB, err := db.DB()
	if err != nil {
		return nil, fmt.Errorf("failed to get database instance: %w", err)
	}
	if err := sqlDB.Ping(); err != nil {
		return nil, fmt.Errorf("database ping failed: %w", err)
	}

	logger.Info("database connection established",
		zap.String("driver", cfg.Database.Driver),
		zap.Duration("connection_time", time.Since(startTime)))

	if cfg.Database.AutoMigrate && len(models) > 0 {
		migrationStart := time.Now()
		if err := dropReplacedSchemas(db, models); err != nil {
			return nil, err
		}
		if err := db.AutoMigrate(models...); err != nil {
			return nil, fmt.Errorf("failed to auto-migrate models: %w", err)
		}
		if err := dropReplacedIndexes(db, models); err != nil {
			return nil, err
		}
		logger.Info("auto-migration completed",
			zap.Int("model_count", len(models)),
			zap.Duration("migration_duration", time.Since(migrationStart)))
	}

	return db, nil
}

type schemaReplacer interface {
	ReplacedSchema() (marker string, tables []string)
}

func dropReplacedSchemas(db *gorm.DB, models []any) error {
	for _, model := range models {
		replacer, ok := model.(schemaReplacer)
		if !ok {
			continue
		}
		marker, tables := replacer.ReplacedSchema()
		if !db.Migrator().HasTable(marker) {
			continue
		}
		for _, table := range tables {
			if err := db.Migrator().DropTable(table); err != nil {
				return fmt.Errorf("failed to drop replaced table %s: %w", table, err)
			}
		}
	}
	return nil
}

type indexReplacer interface {
	ReplacedIndexes() []string
}

func dropReplacedIndexes(db *gorm.DB, models []any) error {
	for _, model := range models {
		replacer, ok := model.(indexReplacer)
		if !ok {
			continue
		}
		for _, name := range replacer.ReplacedIndexes() {
			var err error
			if db.Dialector.Name() != "mysql" {
				err = db.Exec("DROP INDEX IF EXISTS ?", clause.Table{Name: name}).Error
			} else if db.Migrator().HasIndex(model, name) {
				err = db.Migrator().DropIndex(model, name)
			}
			if err != nil {
				return fmt.Errorf("failed to drop replaced index %s: %w", name, err)
			}
		}
	}
	return nil
}
