package apikey

import (
	"berth/internal/domain/authz"
	"berth/internal/domain/server"
	"berth/internal/domain/user"
	"errors"
	"fmt"
	"strings"

	"go.uber.org/zap"
	"gorm.io/gorm"
)

var ErrAPIKeyNotFound = errors.New("API key not found")

type ScopeEntriesError struct {
	Entries map[int]string
}

func (e *ScopeEntriesError) Error() string {
	return fmt.Sprintf("%d scope entries cannot be granted", len(e.Entries))
}

type ScopeChanges struct {
	Added   []APIKeyScope
	Removed []APIKeyScope
}

func (s *Service) checkScopeGrant(p authz.Principal, serverID *uint, permission user.Permission) error {
	if permission.IsAPIKeyOnly {
		if !strings.HasPrefix(permission.Name, "admin.") {
			return nil
		}
		admin, err := s.hasAdminRole(p)
		if err != nil {
			return err
		}
		if !admin {
			return errors.New("admin role required to grant admin API key scopes")
		}
		return nil
	}

	if serverID != nil {
		var srv server.Server
		if err := s.db.First(&srv, *serverID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errors.New("server not found")
			}
			return err
		}
		hasAccess, err := s.authzSvc.HasServerAccess(p, *serverID)
		if err != nil {
			return errors.New("failed to verify server access")
		}
		if !hasAccess {
			return errors.New("you do not have access to this server")
		}
		hasPermission, err := s.authzSvc.HasServerPermission(p, *serverID, permission.Name)
		if err != nil {
			return errors.New("failed to verify permission")
		}
		if !hasPermission {
			return errors.New("you do not have this permission to grant")
		}
		return nil
	}

	accessibleServers, err := s.authzSvc.ReachableServerIDs(p)
	if err != nil {
		return errors.New("failed to verify server access")
	}
	if len(accessibleServers) == 0 {
		return errors.New("you do not have access to any servers")
	}
	for _, srvID := range accessibleServers {
		hasPermission, err := s.authzSvc.HasServerPermission(p, srvID, permission.Name)
		if err == nil && hasPermission {
			return nil
		}
	}
	return errors.New("you do not have this permission on any accessible server")
}

func (s *Service) hasAdminRole(p authz.Principal) (bool, error) {
	var u user.User
	if err := s.db.Preload("Roles").First(&u, p.UserID()).Error; err != nil {
		s.logger.Error("failed to load user roles",
			zap.Error(err),
			zap.Uint("user_id", p.UserID()),
		)
		return false, errors.New("failed to verify user permissions")
	}
	for _, role := range u.Roles {
		if role.IsAdmin {
			return true, nil
		}
	}
	return false, nil
}

type scopeIdentity struct {
	serverID     uint
	allServers   bool
	stackPattern string
	permissionID uint
}

func identityOf(serverID *uint, stackPattern string, permissionID uint) scopeIdentity {
	if serverID == nil {
		return scopeIdentity{allServers: true, stackPattern: stackPattern, permissionID: permissionID}
	}
	return scopeIdentity{serverID: *serverID, stackPattern: stackPattern, permissionID: permissionID}
}

func (s *Service) ReplaceScopes(p authz.Principal, apiKeyID uint, entries []AddScopeRequest) (*ScopeChanges, error) {
	var apiKey APIKey
	if err := s.db.Where("id = ? AND user_id = ?", apiKeyID, p.UserID()).First(&apiKey).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAPIKeyNotFound
		}
		return nil, err
	}

	permissions := map[string]user.Permission{}
	failures := map[int]string{}
	desired := map[scopeIdentity]APIKeyScope{}
	for index, entry := range entries {
		if err := entry.Validate(); err != nil {
			failures[index] = err.Error()
			continue
		}
		permission, known := permissions[entry.Permission]
		if !known {
			if err := s.db.Where("name = ?", entry.Permission).First(&permission).Error; err != nil {
				if !errors.Is(err, gorm.ErrRecordNotFound) {
					return nil, err
				}
				failures[index] = fmt.Sprintf("permission '%s' not found", entry.Permission)
				continue
			}
			permissions[entry.Permission] = permission
		}
		if err := s.checkScopeGrant(p, entry.ServerID, permission); err != nil {
			failures[index] = err.Error()
			continue
		}
		desired[identityOf(entry.ServerID, entry.StackPattern, permission.ID)] = APIKeyScope{
			APIKeyID:     apiKeyID,
			ServerID:     entry.ServerID,
			StackPattern: entry.StackPattern,
			PermissionID: permission.ID,
		}
	}
	if len(failures) > 0 {
		s.logger.Warn("API key scope replacement refused",
			zap.Uint("user_id", p.UserID()),
			zap.Uint("api_key_id", apiKeyID),
			zap.Any("failures", failures),
		)
		return nil, &ScopeEntriesError{Entries: failures}
	}

	changes := &ScopeChanges{Added: []APIKeyScope{}, Removed: []APIKeyScope{}}
	permissionNames := map[uint]string{}
	for name, permission := range permissions {
		permissionNames[permission.ID] = name
	}
	err := s.db.Transaction(func(tx *gorm.DB) error {
		var existing []APIKeyScope
		if err := tx.Preload("Permission").Where("api_key_id = ?", apiKeyID).Find(&existing).Error; err != nil {
			return err
		}
		for _, scope := range existing {
			identity := identityOf(scope.ServerID, scope.StackPattern, scope.PermissionID)
			if _, keep := desired[identity]; keep {
				delete(desired, identity)
				continue
			}
			if err := tx.Delete(&scope).Error; err != nil {
				return err
			}
			changes.Removed = append(changes.Removed, scope)
		}
		for _, scope := range desired {
			if err := tx.Create(&scope).Error; err != nil {
				return err
			}
			scope.Permission.Name = permissionNames[scope.PermissionID]
			changes.Added = append(changes.Added, scope)
		}
		return nil
	})
	if err != nil {
		s.logger.Error("failed to replace API key scopes",
			zap.Error(err),
			zap.Uint("api_key_id", apiKeyID),
		)
		return nil, err
	}

	s.logger.Info("API key scopes replaced",
		zap.Uint("api_key_id", apiKeyID),
		zap.Int("added", len(changes.Added)),
		zap.Int("removed", len(changes.Removed)),
	)
	return changes, nil
}

func (s *Service) GrantablePermissions(p authz.Principal) (*GrantablePermissionsData, error) {
	var permissions []user.Permission
	if err := s.db.Order("name").Find(&permissions).Error; err != nil {
		return nil, err
	}
	serverIDs, err := s.authzSvc.ReachableServerIDs(p)
	if err != nil {
		return nil, err
	}
	var servers []server.Server
	if len(serverIDs) > 0 {
		if err := s.db.Where("id IN ?", serverIDs).Order("name").Find(&servers).Error; err != nil {
			return nil, err
		}
	}

	data := &GrantablePermissionsData{
		Permissions: make([]GrantablePermission, 0, len(permissions)),
		AllServers:  []string{},
		Servers:     make([]GrantableServer, 0, len(servers)),
	}
	for _, permission := range permissions {
		data.Permissions = append(data.Permissions, GrantablePermission{
			Name:         permission.Name,
			Description:  permission.Description,
			IsAPIKeyOnly: permission.IsAPIKeyOnly,
		})
		if s.checkScopeGrant(p, nil, permission) == nil {
			data.AllServers = append(data.AllServers, permission.Name)
		}
	}
	for _, srv := range servers {
		grantable := GrantableServer{ServerID: srv.ID, ServerName: srv.Name, Permissions: []string{}}
		for _, permission := range permissions {
			if s.checkScopeGrant(p, &srv.ID, permission) == nil {
				grantable.Permissions = append(grantable.Permissions, permission.Name)
			}
		}
		data.Servers = append(data.Servers, grantable)
	}
	return data, nil
}
