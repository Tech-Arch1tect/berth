package app

import (
	"fmt"
	"path/filepath"
	"sync"
	"testing"

	"berth/internal/pkg/config"

	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
	"gorm.io/gorm"
)

type concurrencyRow struct {
	ID   uint `gorm:"primaryKey"`
	Name string
}

func TestSQLiteTransactionsThatReadThenWriteDoNotFailUnderConcurrency(t *testing.T) {
	cfg := &config.Config{}
	cfg.Database.Driver = "sqlite"
	cfg.Database.DSN = filepath.Join(t.TempDir(), "concurrency.db")
	db, err := OpenDatabase(cfg, zap.NewNop())
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&concurrencyRow{}))

	var wg sync.WaitGroup
	errs := make(chan error, 40)
	for i := range 40 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			errs <- db.Transaction(func(tx *gorm.DB) error {
				var count int64
				if err := tx.Model(&concurrencyRow{}).Count(&count).Error; err != nil {
					return err
				}
				return tx.Create(&concurrencyRow{Name: fmt.Sprint(i)}).Error
			})
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		require.NoError(t, err)
	}
}

func TestSQLiteDSNKeepsAnExplicitTransactionLockMode(t *testing.T) {
	require.Equal(t, "app.db?_txlock=immediate", sqliteDSNWithImmediateTransactions("app.db"))
	require.Equal(t, "file::memory:?cache=shared&_txlock=immediate", sqliteDSNWithImmediateTransactions("file::memory:?cache=shared"))
	require.Equal(t, "app.db?_txlock=deferred", sqliteDSNWithImmediateTransactions("app.db?_txlock=deferred"))
}
