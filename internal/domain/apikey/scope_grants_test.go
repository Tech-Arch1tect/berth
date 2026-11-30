package apikey

import (
	"errors"
	"fmt"
	"slices"
	"sort"
	"sync/atomic"
	"testing"

	"berth/internal/domain/authz"
	"berth/internal/domain/server"
	"berth/internal/domain/user"

	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

var scopeGrantsDBCounter atomic.Int64

type grantAuthorizer struct {
	servers     []uint
	permissions map[uint][]string
}

func (a grantAuthorizer) HasServerAccess(_ authz.Principal, serverID uint) (bool, error) {
	return slices.Contains(a.servers, serverID), nil
}

func (a grantAuthorizer) HasServerPermission(_ authz.Principal, serverID uint, permission string) (bool, error) {
	return slices.Contains(a.permissions[serverID], permission), nil
}

func (a grantAuthorizer) ReachableServerIDs(authz.Principal) ([]uint, error) {
	return a.servers, nil
}

type grantFixture struct {
	db      *gorm.DB
	service *Service
	member  authz.Principal
	admin   authz.Principal
	keyID   uint
}

func newGrantFixture(t *testing.T) grantFixture {
	t.Helper()
	dsn := fmt.Sprintf("file:scope_grants_test_%d?mode=memory&cache=shared", scopeGrantsDBCounter.Add(1))
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&user.User{}, &user.Role{}, &user.Permission{}, &server.Server{}, &APIKey{}, &APIKeyScope{}))

	for _, permission := range []user.Permission{
		{Name: "stacks.read", Description: "View stacks"},
		{Name: "files.write", Description: "Modify files"},
		{Name: "servers.read", Description: "View servers", IsAPIKeyOnly: true},
		{Name: "admin.users.read", Description: "View users", IsAPIKeyOnly: true},
	} {
		require.NoError(t, db.Create(&permission).Error)
	}
	require.NoError(t, db.Create(&server.Server{Name: "alpha", Host: "a"}).Error)
	require.NoError(t, db.Create(&server.Server{Name: "beta", Host: "b"}).Error)

	member := user.User{Username: "member", Email: "m@x", Password: "x", Roles: []user.Role{{Name: "developer"}}}
	admin := user.User{Username: "admin", Email: "a@x", Password: "x", Roles: []user.Role{{Name: "admin", IsAdmin: true}}}
	require.NoError(t, db.Create(&member).Error)
	require.NoError(t, db.Create(&admin).Error)

	key := APIKey{UserID: member.ID, Name: "agent", KeyPrefix: "brth_x", KeyHash: fmt.Sprint("hash-", member.ID)}
	require.NoError(t, db.Create(&key).Error)

	authorizer := grantAuthorizer{
		servers:     []uint{1, 2},
		permissions: map[uint][]string{1: {"stacks.read", "files.write"}, 2: {"stacks.read"}},
	}
	return grantFixture{
		db:      db,
		service: NewService(db, zap.NewNop(), authorizer),
		member:  authz.NewPrincipal(member.ID, false, nil),
		admin:   authz.NewPrincipal(admin.ID, true, nil),
		keyID:   key.ID,
	}
}

func (f grantFixture) storedScopes(t *testing.T) []string {
	t.Helper()
	var scopes []APIKeyScope
	require.NoError(t, f.db.Preload("Permission").Where("api_key_id = ?", f.keyID).Find(&scopes).Error)
	described := []string{}
	for _, scope := range scopes {
		where := "all"
		if scope.ServerID != nil {
			where = fmt.Sprint(*scope.ServerID)
		}
		described = append(described, fmt.Sprintf("%s|%s|%s", where, scope.StackPattern, scope.Permission.Name))
	}
	sort.Strings(described)
	return described
}

func TestReplaceScopesAppliesTheDesiredSet(t *testing.T) {
	f := newGrantFixture(t)
	changes, err := f.service.ReplaceScopes(f.member, f.keyID, []AddScopeRequest{
		{ServerID: new(uint(1)), StackPattern: "web-*", Permission: "stacks.read"},
		{ServerID: new(uint(1)), StackPattern: "web-*", Permission: "files.write"},
		{StackPattern: "*", Permission: "stacks.read"},
		{StackPattern: "*", Permission: "servers.read"},
		{ServerID: new(uint(1)), StackPattern: "web-*", Permission: "stacks.read"},
	})
	require.NoError(t, err)
	require.Len(t, changes.Added, 4)
	require.Empty(t, changes.Removed)
	require.Equal(t, []string{"1|web-*|files.write", "1|web-*|stacks.read", "all|*|servers.read", "all|*|stacks.read"}, f.storedScopes(t))

	var kept APIKeyScope
	require.NoError(t, f.db.Joins("Permission").Where("api_key_id = ? AND server_id = ? AND \"Permission\".name = ?", f.keyID, 1, "stacks.read").First(&kept).Error)

	changes, err = f.service.ReplaceScopes(f.member, f.keyID, []AddScopeRequest{
		{ServerID: new(uint(1)), StackPattern: "web-*", Permission: "stacks.read"},
		{ServerID: new(uint(2)), StackPattern: "api", Permission: "stacks.read"},
	})
	require.NoError(t, err)
	require.Len(t, changes.Added, 1)
	require.Len(t, changes.Removed, 3)
	require.Equal(t, "stacks.read", changes.Added[0].Permission.Name)
	require.Equal(t, []string{"1|web-*|stacks.read", "2|api|stacks.read"}, f.storedScopes(t))

	var stillThere APIKeyScope
	require.NoError(t, f.db.First(&stillThere, kept.ID).Error, "an unchanged scope keeps its record")
}

func TestReplaceScopesChangesNothingWhenAnyEntryCannotBeGranted(t *testing.T) {
	f := newGrantFixture(t)
	_, err := f.service.ReplaceScopes(f.member, f.keyID, []AddScopeRequest{{StackPattern: "*", Permission: "stacks.read"}})
	require.NoError(t, err)

	_, err = f.service.ReplaceScopes(f.member, f.keyID, []AddScopeRequest{
		{ServerID: new(uint(1)), StackPattern: "web-*", Permission: "files.write"},
		{ServerID: new(uint(2)), StackPattern: "*", Permission: "files.write"},
		{StackPattern: "bad pattern!", Permission: "stacks.read"},
		{StackPattern: "*", Permission: "admin.users.read"},
		{StackPattern: "*", Permission: "no.such"},
	})
	var entries *ScopeEntriesError
	require.True(t, errors.As(err, &entries), "got %v", err)
	require.Equal(t, map[int]string{
		1: "you do not have this permission to grant",
		2: ErrScopeStackPatternInvalidChars.Error(),
		3: "admin role required to grant admin API key scopes",
		4: "permission 'no.such' not found",
	}, entries.Entries)
	require.Equal(t, []string{"all|*|stacks.read"}, f.storedScopes(t))
}

func TestReplaceScopesEmptyListRemovesEverything(t *testing.T) {
	f := newGrantFixture(t)
	_, err := f.service.ReplaceScopes(f.member, f.keyID, []AddScopeRequest{{StackPattern: "*", Permission: "stacks.read"}})
	require.NoError(t, err)
	changes, err := f.service.ReplaceScopes(f.member, f.keyID, []AddScopeRequest{})
	require.NoError(t, err)
	require.Len(t, changes.Removed, 1)
	require.Empty(t, f.storedScopes(t))
}

func TestReplaceScopesRefusesAnotherUsersKey(t *testing.T) {
	f := newGrantFixture(t)
	_, err := f.service.ReplaceScopes(f.admin, f.keyID, []AddScopeRequest{})
	require.ErrorIs(t, err, ErrAPIKeyNotFound)
}

func TestGrantablePermissionsFollowTheGrantRules(t *testing.T) {
	f := newGrantFixture(t)
	data, err := f.service.GrantablePermissions(f.member)
	require.NoError(t, err)
	require.Len(t, data.Permissions, 4)
	require.Equal(t, []string{"files.write", "servers.read", "stacks.read"}, data.AllServers)
	require.Equal(t, []GrantableServer{
		{ServerID: 1, ServerName: "alpha", Permissions: []string{"files.write", "servers.read", "stacks.read"}},
		{ServerID: 2, ServerName: "beta", Permissions: []string{"servers.read", "stacks.read"}},
	}, data.Servers)

	adminData, err := f.service.GrantablePermissions(f.admin)
	require.NoError(t, err)
	require.Contains(t, adminData.AllServers, "admin.users.read")
}
