package dataexport

import (
	"encoding/json"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"berth/internal/app/dbschema"
	"berth/internal/domain/auth/tokens"
	"berth/internal/domain/security"
	"berth/internal/domain/server"
	"berth/internal/domain/user"
	"berth/internal/pkg/crypto"
	"berth/seeds"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

const password = "a long export password"

type signIns struct{ ended int }

func (s *signIns) EndAllSignIns(*gorm.DB) error {
	s.ended++
	return nil
}

type setup struct {
	*Service
	db      *gorm.DB
	crypto  *crypto.Crypto
	signIns *signIns
}

func newSetup(t *testing.T, secret string) setup {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "berth.db")), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(dbschema.Models()...))
	encryption := crypto.NewCrypto(secret)
	ended := &signIns{}
	return setup{Service: NewService(db, encryption, ended, zap.NewNop()), db: db, crypto: encryption, signIns: ended}
}

func (s setup) addUser(t *testing.T, name string, admin bool) user.User {
	t.Helper()
	role := user.Role{Name: name + "-role", IsAdmin: admin}
	require.NoError(t, s.db.Create(&role).Error)
	account := user.User{Username: name, Email: name + "@example.com", Password: "hash-of-" + name, Roles: []user.Role{role}}
	require.NoError(t, s.db.Create(&account).Error)
	return account
}

func (s setup) addServer(t *testing.T, name string) server.Server {
	t.Helper()
	token, err := s.crypto.Encrypt("token-of-" + name)
	require.NoError(t, err)
	added := server.Server{Name: name, Host: name, Port: 8080, AccessToken: token, IsActive: true}
	require.NoError(t, s.db.Create(&added).Error)
	return added
}

func (s setup) usernames(t *testing.T) []string {
	t.Helper()
	var names []string
	require.NoError(t, s.db.Model(&user.User{}).Order("id").Pluck("username", &names).Error)
	return names
}

func TestEveryTableIsCarriedClearedOrKept(t *testing.T) {
	s := newSetup(t, "source")
	decided := []any{&security.SecurityAuditLog{}, &seeds.SeedTracker{}, &tokens.RevokedToken{}, &tokens.SignInCutoff{}}
	decided = append(decided, clearedModels...)
	for _, carried := range carriedTables {
		decided = append(decided, carried.model)
	}
	names := []string{"sqlite_sequence"}
	for _, model := range decided {
		sch, err := parseSchema(s.db, model)
		require.NoError(t, err)
		names = append(names, sch.Table)
	}

	existing, err := s.db.Migrator().GetTables()
	require.NoError(t, err)
	assert.ElementsMatch(t, existing, names)
}

func TestImportKeepsDeletedRowsWithoutTheirCredentials(t *testing.T) {
	source, target := newSetup(t, "source"), newSetup(t, "target")
	source.addUser(t, "admin", true)
	removed := source.addServer(t, "removed")
	kept := source.addServer(t, "kept")
	require.NoError(t, source.db.Delete(&removed).Error)

	file, err := source.ExportData(password)
	require.NoError(t, err)
	summary, err := target.ImportData(file, password)
	require.NoError(t, err)

	assert.Equal(t, 1, summary.ServersImported)
	assert.Equal(t, 1, target.signIns.ended)
	var moved server.Server
	require.NoError(t, target.db.First(&moved, kept.ID).Error)
	token, err := target.crypto.Decrypt(moved.AccessToken)
	require.NoError(t, err)
	assert.Equal(t, "token-of-kept", token)
	var gone server.Server
	require.NoError(t, target.db.Unscoped().First(&gone, removed.ID).Error)
	assert.True(t, gone.DeletedAt.Valid)
	assert.Empty(t, gone.AccessToken)
}

func TestImportKeepsTheSecurityAuditLog(t *testing.T) {
	source, target := newSetup(t, "source"), newSetup(t, "target")
	source.addUser(t, "admin", true)
	require.NoError(t, target.db.Create(&security.SecurityAuditLog{EventType: "user.created", EventCategory: "user", Severity: "low", Success: true}).Error)

	file, err := source.ExportData(password)
	require.NoError(t, err)
	_, err = target.ImportData(file, password)
	require.NoError(t, err)

	var entries int64
	require.NoError(t, target.db.Model(&security.SecurityAuditLog{}).Count(&entries).Error)
	assert.Equal(t, int64(1), entries)
}

func TestExportFailsWhenACredentialCannotBeRead(t *testing.T) {
	source := newSetup(t, "source")
	source.addServer(t, "live")
	source.Service.crypto = crypto.NewCrypto("changed")

	_, err := source.ExportData(password)

	require.ErrorContains(t, err, "failed to export servers")
}

func TestRefusedImportsChangeNothing(t *testing.T) {
	source := newSetup(t, "source")
	source.addUser(t, "imported", true)
	file, err := source.ExportData(password)
	require.NoError(t, err)

	altered := func(change func(contents map[string]any)) []byte {
		plain, err := decryptFile(file, password)
		require.NoError(t, err)
		var contents map[string]any
		require.NoError(t, json.Unmarshal(plain, &contents))
		change(contents)
		encoded, err := json.Marshal(contents)
		require.NoError(t, err)
		encrypted, err := encryptFile(encoded, password)
		require.NoError(t, err)
		return encrypted
	}
	tables := func(contents map[string]any) map[string]any { return contents["tables"].(map[string]any) }
	firstUser := func(contents map[string]any) map[string]any {
		return tables(contents)["users"].([]any)[0].(map[string]any)
	}

	cases := map[string]struct {
		file     []byte
		password string
		want     error
	}{
		"wrong password":     {file, "another long password", ErrUnreadableFile},
		"not an export":      {[]byte("hello"), password, ErrUnreadableFile},
		"empty object":       {[]byte("{}"), password, ErrUnreadableFile},
		"older export":       {altered(func(c map[string]any) { c["version"] = "1.0"; c["users"] = []any{}; delete(c, "tables") }), password, ErrFileWithoutCredentials},
		"later version":      {altered(func(c map[string]any) { c["version"] = "3.0" }), password, ErrUnknownFileVersion},
		"unknown table":      {altered(func(c map[string]any) { tables(c)["new_table"] = []any{} }), password, ErrUnknownFileVersion},
		"missing table":      {altered(func(c map[string]any) { delete(tables(c), "api_keys") }), password, ErrUnknownFileVersion},
		"unknown column":     {altered(func(c map[string]any) { firstUser(c)["new_column"] = 1 }), password, ErrUnknownFileVersion},
		"no administrator":   {altered(func(c map[string]any) { tables(c)["user_roles"] = []any{} }), password, ErrNoAdministrator},
		"admin cannot login": {altered(func(c map[string]any) { firstUser(c)["password"] = "" }), password, ErrNoAdministrator},
		"admin was deleted":  {altered(func(c map[string]any) { firstUser(c)["deleted_at"] = time.Now() }), password, ErrNoAdministrator},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			target := newSetup(t, "target")
			target.addUser(t, "existing", true)

			_, err := target.ImportData(tc.file, tc.password)

			assert.True(t, errors.Is(err, tc.want), "got %v", err)
			assert.Equal(t, []string{"existing"}, target.usernames(t))
			assert.Zero(t, target.signIns.ended)
		})
	}
}

func TestImportThatFailsPartwayChangesNothing(t *testing.T) {
	source, target := newSetup(t, "source"), newSetup(t, "target")
	source.addUser(t, "imported", true)
	target.addUser(t, "existing", true)
	file, err := source.ExportData(password)
	require.NoError(t, err)
	require.NoError(t, target.db.Exec("CREATE TRIGGER refuse BEFORE INSERT ON user_roles BEGIN SELECT RAISE(ABORT, 'refused'); END").Error)

	_, err = target.ImportData(file, password)

	require.ErrorContains(t, err, "failed to import user_roles")
	assert.Equal(t, []string{"existing"}, target.usernames(t))
}
