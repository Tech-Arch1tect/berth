package rbac

import (
	"errors"
	"fmt"
	"sort"
	"sync/atomic"
	"testing"

	"berth/internal/domain/apikey"
	"berth/internal/domain/server"
	usermodel "berth/internal/domain/user"

	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

var stackGrantsDBCounter atomic.Int64

type stackGrantFixture struct {
	db          *gorm.DB
	service     *Service
	roleID      uint
	adminRoleID uint
	permission  map[string]uint
}

func newStackGrantFixture(t *testing.T) stackGrantFixture {
	t.Helper()
	dsn := fmt.Sprintf("file:stack_grants_test_%d?mode=memory&cache=shared", stackGrantsDBCounter.Add(1))
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&usermodel.Role{}, &usermodel.Permission{}, &usermodel.ServerRoleStackPermission{}, &server.Server{}))

	permission := map[string]uint{}
	for _, p := range []usermodel.Permission{
		{Name: "stacks.read"},
		{Name: "files.write"},
		{Name: "servers.read", IsAPIKeyOnly: true},
	} {
		require.NoError(t, db.Create(&p).Error)
		permission[p.Name] = p.ID
	}
	require.NoError(t, db.Create(&server.Server{Name: "alpha", Host: "a"}).Error)
	require.NoError(t, db.Create(&server.Server{Name: "beta", Host: "b"}).Error)
	role := usermodel.Role{Name: "developer"}
	admin := usermodel.Role{Name: "admin", IsAdmin: true}
	require.NoError(t, db.Create(&role).Error)
	require.NoError(t, db.Create(&admin).Error)

	return stackGrantFixture{db: db, service: NewService(db, zap.NewNop()), roleID: role.ID, adminRoleID: admin.ID, permission: permission}
}

func (f stackGrantFixture) rule(serverID uint, pattern, permission string) CreateStackPermissionRequest {
	return CreateStackPermissionRequest{ServerID: serverID, StackPattern: pattern, PermissionID: f.permission[permission]}
}

func (f stackGrantFixture) storedRules(t *testing.T) []string {
	t.Helper()
	var rules []usermodel.ServerRoleStackPermission
	require.NoError(t, f.db.Preload("Permission").Where("role_id = ?", f.roleID).Find(&rules).Error)
	described := []string{}
	for _, rule := range rules {
		described = append(described, fmt.Sprintf("%d|%s|%s", rule.ServerID, rule.StackPattern, rule.Permission.Name))
	}
	sort.Strings(described)
	return described
}

func TestReplaceRoleStackPermissionsAppliesTheDesiredSet(t *testing.T) {
	f := newStackGrantFixture(t)
	changes, err := f.service.ReplaceRoleStackPermissions(f.roleID, []CreateStackPermissionRequest{
		f.rule(1, "web-*", "stacks.read"),
		f.rule(1, "web-*", "files.write"),
		f.rule(2, "*", "stacks.read"),
		f.rule(1, "web-*", "stacks.read"),
	})
	require.NoError(t, err)
	require.Len(t, changes.Added, 3)
	require.Equal(t, []string{"1|web-*|files.write", "1|web-*|stacks.read", "2|*|stacks.read"}, f.storedRules(t))

	var kept usermodel.ServerRoleStackPermission
	require.NoError(t, f.db.Where("role_id = ? AND server_id = 2", f.roleID).First(&kept).Error)

	changes, err = f.service.ReplaceRoleStackPermissions(f.roleID, []CreateStackPermissionRequest{
		f.rule(2, "*", "stacks.read"),
		f.rule(2, "api", "files.write"),
	})
	require.NoError(t, err)
	require.Len(t, changes.Added, 1)
	require.Len(t, changes.Removed, 2)
	require.Equal(t, "files.write", changes.Added[0].PermissionName)
	require.Equal(t, "beta", changes.Added[0].ServerName)
	require.Equal(t, "alpha", changes.Removed[0].ServerName)
	require.Equal(t, []string{"2|*|stacks.read", "2|api|files.write"}, f.storedRules(t))
	require.NoError(t, f.db.First(&usermodel.ServerRoleStackPermission{}, kept.ID).Error, "an unchanged rule keeps its record")
}

func TestReplaceRoleStackPermissionsChangesNothingWhenAnyRuleIsInvalid(t *testing.T) {
	f := newStackGrantFixture(t)
	_, err := f.service.ReplaceRoleStackPermissions(f.roleID, []CreateStackPermissionRequest{f.rule(1, "*", "stacks.read")})
	require.NoError(t, err)

	_, err = f.service.ReplaceRoleStackPermissions(f.roleID, []CreateStackPermissionRequest{
		f.rule(2, "*", "files.write"),
		f.rule(9, "*", "stacks.read"),
		f.rule(1, "bad pattern", "stacks.read"),
		f.rule(1, "*", "servers.read"),
		{ServerID: 1, StackPattern: "*", PermissionID: 999},
	})
	var entries *StackPermissionEntriesError
	require.True(t, errors.As(err, &entries), "got %v", err)
	require.Equal(t, map[int]string{
		1: ErrStackPermissionServerMissing.Error(),
		2: apikey.ErrScopeStackPatternInvalidChars.Error(),
		3: ErrAPIKeyOnlyRolePermission.Error(),
		4: ErrStackPermissionNotFound.Error(),
	}, entries.Entries)
	require.Equal(t, []string{"1|*|stacks.read"}, f.storedRules(t))
}

func TestReplaceRoleStackPermissionsEmptyListRemovesEverything(t *testing.T) {
	f := newStackGrantFixture(t)
	_, err := f.service.ReplaceRoleStackPermissions(f.roleID, []CreateStackPermissionRequest{f.rule(1, "*", "stacks.read")})
	require.NoError(t, err)
	_, err = f.service.ReplaceRoleStackPermissions(f.roleID, []CreateStackPermissionRequest{})
	require.NoError(t, err)
	require.Empty(t, f.storedRules(t))
}

func TestStackPermissionChangesRefuseTheAdminRoleAndUnknownRoles(t *testing.T) {
	f := newStackGrantFixture(t)
	_, err := f.service.ReplaceRoleStackPermissions(f.adminRoleID, []CreateStackPermissionRequest{})
	require.ErrorIs(t, err, ErrAdminRoleStackPermissions)
	_, _, err = f.service.CreateRoleStackPermission(f.adminRoleID, f.rule(1, "*", "stacks.read"))
	require.ErrorIs(t, err, ErrAdminRoleStackPermissions)
	_, err = f.service.ReplaceRoleStackPermissions(999, []CreateStackPermissionRequest{})
	require.ErrorIs(t, err, ErrRoleNotFound)
}

func TestCreateRoleStackPermissionSharesTheRules(t *testing.T) {
	f := newStackGrantFixture(t)
	_, saved, err := f.service.CreateRoleStackPermission(f.roleID, f.rule(1, "web-*", "stacks.read"))
	require.NoError(t, err)
	require.Equal(t, "alpha", saved.ServerName)
	_, _, err = f.service.CreateRoleStackPermission(f.roleID, f.rule(1, "web-*", "stacks.read"))
	require.ErrorIs(t, err, ErrDuplicateStackPermission)
	_, _, err = f.service.CreateRoleStackPermission(f.roleID, f.rule(9, "*", "stacks.read"))
	require.ErrorIs(t, err, ErrStackPermissionServerMissing)
	_, _, err = f.service.CreateRoleStackPermission(f.roleID, f.rule(1, "a b", "stacks.read"))
	require.ErrorIs(t, err, apikey.ErrScopeStackPatternInvalidChars)
	require.Equal(t, []string{"1|web-*|stacks.read"}, f.storedRules(t))
}
