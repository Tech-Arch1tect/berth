package app

import (
	"path/filepath"
	"testing"

	"berth/internal/domain/server"
	"berth/internal/pkg/config"

	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
)

func TestMigrationDropsTheRegistryCredentialIndexThatIgnoredImagePatterns(t *testing.T) {
	cfg := &config.Config{}
	cfg.Database.Driver = "sqlite"
	cfg.Database.DSN = filepath.Join(t.TempDir(), "migration.db")
	cfg.Database.AutoMigrate = true

	db, err := OpenDatabase(cfg, zap.NewNop(), &server.ServerRegistryCredential{})
	require.NoError(t, err)
	require.NoError(t, db.Exec("CREATE UNIQUE INDEX idx_server_stack_registry ON server_registry_credentials (server_id, stack_pattern, registry_url)").Error)
	require.True(t, db.Migrator().HasIndex(&server.ServerRegistryCredential{}, "idx_server_stack_registry"))

	db, err = OpenDatabase(cfg, zap.NewNop(), &server.ServerRegistryCredential{})
	require.NoError(t, err)
	require.False(t, db.Migrator().HasIndex(&server.ServerRegistryCredential{}, "idx_server_stack_registry"))

	credential := func(imagePattern string) *server.ServerRegistryCredential {
		return &server.ServerRegistryCredential{ServerID: 1, StackPattern: "*", RegistryURL: "ghcr.io", ImagePattern: imagePattern, Username: "u", Password: "p"}
	}
	require.NoError(t, db.Create(credential("ghcr.io/acme/*")).Error)
	require.NoError(t, db.Create(credential("ghcr.io/other/*")).Error)
	require.NoError(t, db.Create(credential("")).Error)
	require.Error(t, db.Create(credential("ghcr.io/acme/*")).Error)
	require.Error(t, db.Create(credential("")).Error)
}
