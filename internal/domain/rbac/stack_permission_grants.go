package rbac

import (
	"berth/internal/domain/apikey"
	"berth/internal/domain/server"
	usermodel "berth/internal/domain/user"
	"errors"
	"fmt"

	"go.uber.org/zap"
	"gorm.io/gorm"
)

var (
	ErrRoleNotFound                 = errors.New("role not found")
	ErrAdminRoleStackPermissions    = errors.New("cannot manage server permissions for admin role")
	ErrStackPermissionNotFound      = errors.New("permission not found")
	ErrAPIKeyOnlyRolePermission     = errors.New("API-key-only permissions cannot be assigned to roles")
	ErrStackPermissionServerMissing = errors.New("server not found")
	ErrDuplicateStackPermission     = errors.New("Permission already exists for this server and stack pattern")
)

type StackPermissionEntriesError struct {
	Entries map[int]string
}

func (e *StackPermissionEntriesError) Error() string {
	return fmt.Sprintf("%d stack permission entries cannot be saved", len(e.Entries))
}

type SavedRoleStackPermission struct {
	Rule           usermodel.ServerRoleStackPermission
	PermissionName string
	ServerName     string
}

type RoleStackPermissionChanges struct {
	Role    usermodel.Role
	Added   []SavedRoleStackPermission
	Removed []SavedRoleStackPermission
}

type stackPermissionIdentity struct {
	serverID     uint
	stackPattern string
	permissionID uint
}

func (s *Service) editableRole(tx *gorm.DB, roleID uint) (*usermodel.Role, error) {
	var role usermodel.Role
	if err := tx.First(&role, roleID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrRoleNotFound
		}
		return nil, err
	}
	if role.IsAdmin {
		return nil, ErrAdminRoleStackPermissions
	}
	return &role, nil
}

func (s *Service) checkStackPermissionEntry(tx *gorm.DB, entry CreateStackPermissionRequest) (*SavedRoleStackPermission, error) {
	if err := entry.Validate(); err != nil {
		return nil, err
	}
	if err := apikey.ValidateStackPattern(entry.StackPattern); err != nil {
		return nil, err
	}
	var permission usermodel.Permission
	if err := tx.First(&permission, entry.PermissionID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrStackPermissionNotFound
		}
		return nil, err
	}
	if permission.IsAPIKeyOnly {
		return nil, ErrAPIKeyOnlyRolePermission
	}
	var srv server.Server
	if err := tx.First(&srv, entry.ServerID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrStackPermissionServerMissing
		}
		return nil, err
	}
	return &SavedRoleStackPermission{
		Rule: usermodel.ServerRoleStackPermission{
			ServerID:     entry.ServerID,
			PermissionID: entry.PermissionID,
			StackPattern: entry.StackPattern,
		},
		PermissionName: permission.Name,
		ServerName:     srv.Name,
	}, nil
}

func (s *Service) CreateRoleStackPermission(roleID uint, entry CreateStackPermissionRequest) (*usermodel.Role, *SavedRoleStackPermission, error) {
	var role *usermodel.Role
	var saved *SavedRoleStackPermission
	err := s.db.Transaction(func(tx *gorm.DB) error {
		var err error
		if role, err = s.editableRole(tx, roleID); err != nil {
			return err
		}
		if saved, err = s.checkStackPermissionEntry(tx, entry); err != nil {
			return err
		}
		var count int64
		if err := tx.Model(&usermodel.ServerRoleStackPermission{}).
			Where("server_id = ? AND role_id = ? AND permission_id = ? AND stack_pattern = ?",
				entry.ServerID, roleID, entry.PermissionID, entry.StackPattern).
			Count(&count).Error; err != nil {
			return err
		}
		if count > 0 {
			return ErrDuplicateStackPermission
		}
		saved.Rule.RoleID = roleID
		return tx.Create(&saved.Rule).Error
	})
	if err != nil {
		return nil, nil, err
	}
	return role, saved, nil
}

func (s *Service) ReplaceRoleStackPermissions(roleID uint, entries []CreateStackPermissionRequest) (*RoleStackPermissionChanges, error) {
	changes := &RoleStackPermissionChanges{
		Added:   []SavedRoleStackPermission{},
		Removed: []SavedRoleStackPermission{},
	}
	err := s.db.Transaction(func(tx *gorm.DB) error {
		role, err := s.editableRole(tx, roleID)
		if err != nil {
			return err
		}
		changes.Role = *role

		desired := map[stackPermissionIdentity]SavedRoleStackPermission{}
		order := []stackPermissionIdentity{}
		failures := map[int]string{}
		for index, entry := range entries {
			saved, err := s.checkStackPermissionEntry(tx, entry)
			if err != nil {
				failures[index] = err.Error()
				continue
			}
			identity := stackPermissionIdentity{entry.ServerID, entry.StackPattern, entry.PermissionID}
			if _, seen := desired[identity]; !seen {
				order = append(order, identity)
			}
			saved.Rule.RoleID = roleID
			desired[identity] = *saved
		}
		if len(failures) > 0 {
			return &StackPermissionEntriesError{Entries: failures}
		}

		var existing []usermodel.ServerRoleStackPermission
		if err := tx.Preload("Permission").Where("role_id = ?", roleID).Find(&existing).Error; err != nil {
			return err
		}
		for _, rule := range existing {
			identity := stackPermissionIdentity{rule.ServerID, rule.StackPattern, rule.PermissionID}
			if _, keep := desired[identity]; keep {
				delete(desired, identity)
				continue
			}
			if err := tx.Delete(&rule).Error; err != nil {
				return err
			}
			removed := SavedRoleStackPermission{Rule: rule, PermissionName: rule.Permission.Name, ServerName: unknownServerName}
			var srv server.Server
			if tx.Unscoped().Select("name").Limit(1).Find(&srv, rule.ServerID).RowsAffected == 1 {
				removed.ServerName = srv.Name
			}
			changes.Removed = append(changes.Removed, removed)
		}
		for _, identity := range order {
			saved, add := desired[identity]
			if !add {
				continue
			}
			if err := tx.Create(&saved.Rule).Error; err != nil {
				return err
			}
			changes.Added = append(changes.Added, saved)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	s.logger.Info("role stack permissions replaced",
		zap.Uint("role_id", roleID),
		zap.Int("added", len(changes.Added)),
		zap.Int("removed", len(changes.Removed)),
	)
	return changes, nil
}
