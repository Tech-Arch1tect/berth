package rbac

import (
	"errors"
	"fmt"
	"net/http"

	"berth/internal/domain/apikey"

	"berth/internal/domain/security"
	"berth/internal/domain/session"
	"berth/internal/pkg/echoparams"
	"berth/internal/pkg/response"
	"berth/internal/pkg/validation"

	"berth/internal/domain/auth"
	"berth/internal/domain/auth/totp"
	"berth/internal/domain/server"
	usermodel "berth/internal/domain/user"

	"github.com/labstack/echo/v4"
	"go.uber.org/zap"
	"gorm.io/gorm"
)

type rbacAuditLogger interface {
	LogUserManagementEvent(eventType string, actorUserID uint, actorUsername string, targetUserID uint, targetUsername, ip string, metadata map[string]any) error
	LogRBACEvent(eventType string, actorUserID uint, actorUsername string, targetType string, targetID uint, targetName, ip string, metadata map[string]any) error
}

type UserSessionRevoker interface {
	RevokeAllUserSessions(userID uint) error
}

type APIHandler struct {
	db           *gorm.DB
	rbacSvc      *Service
	totpSvc      *totp.Service
	authSvc      *auth.Service
	auditService rbacAuditLogger
	sessionSvc   UserSessionRevoker
}

func NewAPIHandler(db *gorm.DB, rbacSvc *Service, totpSvc *totp.Service, authSvc *auth.Service, auditService rbacAuditLogger, sessionSvc UserSessionRevoker) *APIHandler {
	return &APIHandler{
		db:           db,
		rbacSvc:      rbacSvc,
		totpSvc:      totpSvc,
		authSvc:      authSvc,
		auditService: auditService,
		sessionSvc:   sessionSvc,
	}
}

func (h *APIHandler) ListUsers(c echo.Context) error {
	var users []usermodel.User
	if err := h.db.Preload("Roles").Find(&users).Error; err != nil {
		return response.Internal(c, "Failed to fetch users")
	}

	userInfos := make([]usermodel.UserInfo, len(users))
	for i, u := range users {
		totpEnabled, err := h.totpSvc.IsUserTOTPEnabled(u.ID)
		if err != nil {
			return response.Internal(c, "Failed to read two-factor status")
		}
		userInfos[i] = usermodel.ToUserInfo(u, totpEnabled)
	}

	return response.OK(c, ListUsersData{Users: userInfos})
}

func (h *APIHandler) CreateUser(c echo.Context) error {
	var req CreateUserRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}

	if err := h.authSvc.ValidatePassword(req.Password); err != nil {
		return response.BadRequest(c, err.Error())
	}

	var existingUser usermodel.User
	if err := h.db.Where("username = ? OR email = ?", req.Username, req.Email).First(&existingUser).Error; err == nil {
		return response.BadRequest(c, "user with this username or email already exists")
	}

	hashedPassword, err := h.authSvc.HashPassword(req.Password)
	if err != nil {
		return response.Internal(c, "failed to process password")
	}

	user := usermodel.User{
		Username: req.Username,
		Email:    req.Email,
		Password: hashedPassword,
	}

	if err := h.db.Create(&user).Error; err != nil {
		return response.Internal(c, "failed to create user")
	}

	if h.authSvc.IsEmailVerificationRequired() {
		if err := h.authSvc.RequestEmailVerification(user.Email); err != nil {
			return response.Internal(c, "user created but failed to send verification email")
		}
	}

	if err := h.db.Preload("Roles").First(&user, user.ID).Error; err != nil {
		return response.Internal(c, "failed to load created user")
	}

	actorUserID, _ := session.GetCurrentUserID(c)
	actorUser, _ := session.LoadCurrentUser(c, h.db)
	actorUsername := ""
	if actorUser != nil {
		actorUsername = actorUser.Username
	}

	h.auditService.LogUserManagementEvent(
		security.EventUserCreated,
		actorUserID,
		actorUsername,
		user.ID,
		user.Email,
		c.RealIP(),
		map[string]any{
			"username": user.Username,
		},
	)

	return response.Created(c, usermodel.ToUserInfo(user, false))
}

func (h *APIHandler) DeleteUser(c echo.Context) error {
	userID, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}

	actorUserID, _ := session.GetCurrentUserID(c)
	if userID == actorUserID {
		return response.BadRequest(c, "cannot delete your own account")
	}

	deletedUser, err := h.rbacSvc.DeleteUser(userID)
	if err != nil {
		if errors.Is(err, ErrLastAdmin) {
			return response.Conflict(c, "Cannot delete the last administrator")
		}
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return response.NotFound(c, "User not found")
		}
		return response.Internal(c, "Failed to delete user")
	}

	sessionsRevoked := false
	if h.sessionSvc != nil {
		sessionsRevoked = h.sessionSvc.RevokeAllUserSessions(userID) == nil
	}

	actorUser, _ := session.LoadCurrentUser(c, h.db)
	actorUsername := ""
	if actorUser != nil {
		actorUsername = actorUser.Username
	}

	h.auditService.LogUserManagementEvent(
		security.EventUserDeleted,
		actorUserID,
		actorUsername,
		userID,
		deletedUser.Email,
		c.RealIP(),
		map[string]any{
			"username":         deletedUser.Username,
			"sessions_revoked": sessionsRevoked,
		},
	)

	return response.OK(c, MessageData{Message: "User deleted successfully"})
}

func (h *APIHandler) GetUserRoles(c echo.Context) error {
	userID, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}

	var user usermodel.User
	if err := h.db.Preload("Roles").First(&user, userID).Error; err != nil {
		return response.NotFound(c, "User not found")
	}

	var allRoles []usermodel.Role
	if err := h.db.Find(&allRoles).Error; err != nil {
		return response.Internal(c, "Failed to fetch roles")
	}

	totpEnabled, err := h.totpSvc.IsUserTOTPEnabled(user.ID)
	if err != nil {
		return response.Internal(c, "Failed to read two-factor status")
	}
	userInfo := usermodel.ToUserInfo(user, totpEnabled)

	roleInfos := make([]usermodel.RoleInfo, len(allRoles))
	for i, role := range allRoles {
		roleInfos[i] = usermodel.RoleInfo{
			ID:          role.ID,
			Name:        role.Name,
			Description: role.Description,
		}
	}

	return response.OK(c, GetUserRolesData{
		User:     userInfo,
		AllRoles: roleInfos,
	})
}

func (h *APIHandler) AssignRole(c echo.Context) error {
	var req AssignRoleRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}

	var targetUser usermodel.User
	h.db.First(&targetUser, req.UserID)

	var role usermodel.Role
	h.db.First(&role, req.RoleID)

	if err := h.rbacSvc.AssignRole(req.UserID, req.RoleID); err != nil {
		return response.Internal(c, "Failed to assign role")
	}

	actorUserID, _ := session.GetCurrentUserID(c)
	actorUser, _ := session.LoadCurrentUser(c, h.db)
	actorUsername := ""
	if actorUser != nil {
		actorUsername = actorUser.Username
	}

	h.auditService.LogUserManagementEvent(
		security.EventUserRoleAssigned,
		actorUserID,
		actorUsername,
		req.UserID,
		targetUser.Email,
		c.RealIP(),
		map[string]any{
			"role_id":   req.RoleID,
			"role_name": role.Name,
		},
	)

	return response.OK(c, MessageData{Message: "Role assigned successfully"})
}

func (h *APIHandler) RevokeRole(c echo.Context) error {
	var req RevokeRoleRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}

	var targetUser usermodel.User
	h.db.First(&targetUser, req.UserID)

	var role usermodel.Role
	h.db.First(&role, req.RoleID)

	if err := h.rbacSvc.RevokeRole(req.UserID, req.RoleID); err != nil {
		if errors.Is(err, ErrLastAdmin) {
			return response.Conflict(c, "Cannot revoke the last administrator's admin role")
		}
		return response.Internal(c, "Failed to revoke role")
	}

	actorUserID, _ := session.GetCurrentUserID(c)
	actorUser, _ := session.LoadCurrentUser(c, h.db)
	actorUsername := ""
	if actorUser != nil {
		actorUsername = actorUser.Username
	}

	h.auditService.LogUserManagementEvent(
		security.EventUserRoleRevoked,
		actorUserID,
		actorUsername,
		req.UserID,
		targetUser.Email,
		c.RealIP(),
		map[string]any{
			"role_id":   req.RoleID,
			"role_name": role.Name,
		},
	)

	return response.OK(c, MessageData{Message: "Role revoked successfully"})
}

func (h *APIHandler) ListRoles(c echo.Context) error {
	roles, err := h.rbacSvc.GetAllRoles()
	if err != nil {
		return response.Internal(c, "Failed to fetch roles")
	}

	roleInfos := make([]usermodel.RoleWithPermissions, len(roles))
	for i, role := range roles {
		roleInfos[i] = usermodel.ToRoleWithPermissions(role)
	}

	return response.OK(c, ListRolesData{Roles: roleInfos})
}

func (h *APIHandler) CreateRole(c echo.Context) error {
	var req CreateRoleRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}

	role, err := h.rbacSvc.CreateRole(req.Name, req.Description)
	if err != nil {
		if errors.Is(err, ErrRoleNameTaken) {
			return response.Conflict(c, err.Error())
		}
		return response.Internal(c, "Failed to create role")
	}

	actorUserID, _ := session.GetCurrentUserID(c)
	actorUser, _ := session.LoadCurrentUser(c, h.db)
	actorUsername := ""
	if actorUser != nil {
		actorUsername = actorUser.Username
	}

	h.auditService.LogRBACEvent(
		security.EventRoleCreated,
		actorUserID,
		actorUsername,
		security.TargetTypeRole,
		role.ID,
		role.Name,
		c.RealIP(),
		map[string]any{
			"description": role.Description,
		},
	)

	return response.Created(c, usermodel.ToRoleWithPermissions(*role))
}

func (h *APIHandler) UpdateRole(c echo.Context) error {
	roleID, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}

	var req UpdateRoleRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}

	role, err := h.rbacSvc.UpdateRole(roleID, req.Name, req.Description)
	if err != nil {
		if errors.Is(err, ErrRoleNameTaken) {
			return response.Conflict(c, err.Error())
		}
		return response.Internal(c, "Failed to update role")
	}

	actorUserID, _ := session.GetCurrentUserID(c)
	actorUser, _ := session.LoadCurrentUser(c, h.db)
	actorUsername := ""
	if actorUser != nil {
		actorUsername = actorUser.Username
	}

	h.auditService.LogRBACEvent(
		security.EventRoleUpdated,
		actorUserID,
		actorUsername,
		security.TargetTypeRole,
		role.ID,
		role.Name,
		c.RealIP(),
		map[string]any{
			"description": role.Description,
		},
	)

	return response.OK(c, usermodel.ToRoleWithPermissions(*role))
}

func (h *APIHandler) DeleteRole(c echo.Context) error {
	roleID, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}

	var role usermodel.Role
	h.db.First(&role, roleID)
	roleName := role.Name

	if err := h.rbacSvc.DeleteRole(roleID); err != nil {
		return response.Internal(c, "Failed to delete role")
	}

	actorUserID, _ := session.GetCurrentUserID(c)
	actorUser, _ := session.LoadCurrentUser(c, h.db)
	actorUsername := ""
	if actorUser != nil {
		actorUsername = actorUser.Username
	}

	h.auditService.LogRBACEvent(
		security.EventRoleDeleted,
		actorUserID,
		actorUsername,
		security.TargetTypeRole,
		roleID,
		roleName,
		c.RealIP(),
		nil,
	)

	return response.OK(c, MessageData{Message: "Role deleted successfully"})
}

func (h *APIHandler) ListRoleServerStackPermissions(c echo.Context) error {
	roleID, err := echoparams.ParseUintParam(c, "roleId")
	if err != nil {
		return err
	}

	var role usermodel.Role
	if err := h.db.First(&role, uint(roleID)).Error; err != nil {
		return response.NotFound(c, "role not found")
	}

	if role.IsAdmin {
		return response.BadRequest(c, "cannot manage server permissions for admin role")
	}

	var servers []server.Server
	if err := h.db.Find(&servers).Error; err != nil {
		return response.Internal(c, "failed to fetch servers")
	}

	var permissions []usermodel.Permission
	if err := h.db.Find(&permissions).Error; err != nil {
		return response.Internal(c, "failed to fetch permissions")
	}

	var serverRoleStackPermissions []usermodel.ServerRoleStackPermission
	if err := h.db.Where("role_id = ?", roleID).Find(&serverRoleStackPermissions).Error; err != nil {
		return response.Internal(c, "failed to fetch role stack permissions")
	}

	roleInfo := usermodel.ToRoleInfo(role)

	serverInfos := make([]ServerInfo, len(servers))
	for i, s := range servers {
		serverInfos[i] = ServerInfo{
			ID:          s.ID,
			Name:        s.Name,
			Description: s.Description,
			Host:        s.Host,
			Port:        s.Port,
			IsActive:    s.IsActive,
		}
	}

	permissionInfos := make([]usermodel.PermissionInfo, len(permissions))
	for i, p := range permissions {
		permissionInfos[i] = usermodel.ToPermissionInfo(p)
	}

	permissionRules := make([]StackPermissionRule, len(serverRoleStackPermissions))
	for i, srsp := range serverRoleStackPermissions {
		permissionRules[i] = StackPermissionRule{
			ID:           srsp.ID,
			ServerID:     srsp.ServerID,
			PermissionID: srsp.PermissionID,
			StackPattern: srsp.StackPattern,
			IsStackBased: true,
		}
	}

	return response.OK(c, ListRoleStackPermissionsData{
		Role:            roleInfo,
		Servers:         serverInfos,
		Permissions:     permissionInfos,
		PermissionRules: permissionRules,
	})
}

func (h *APIHandler) CreateRoleStackPermission(c echo.Context) error {
	roleID, err := echoparams.ParseUintParam(c, "roleId")
	if err != nil {
		return err
	}

	var req CreateStackPermissionRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}

	if req.StackPattern == "" {
		req.StackPattern = "*"
	}

	role, saved, err := h.rbacSvc.CreateRoleStackPermission(roleID, req)
	if err != nil {
		return h.respondStackPermissionError(c, err)
	}

	h.auditStackPermission(c, security.EventPermissionAdded, *role, *saved)
	return response.Created(c, MessageData{Message: "Role stack permission created successfully"})
}

func (h *APIHandler) ReplaceRoleStackPermissions(c echo.Context) error {
	roleID, err := echoparams.ParseUintParam(c, "roleId")
	if err != nil {
		return err
	}

	var req ReplaceStackPermissionsRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}

	changes, err := h.rbacSvc.ReplaceRoleStackPermissions(roleID, req.Rules)
	var entriesErr *StackPermissionEntriesError
	if errors.As(err, &entriesErr) {
		details := make(map[string]string, len(entriesErr.Entries))
		for index, message := range entriesErr.Entries {
			details[fmt.Sprintf("rules.%d", index)] = message
		}
		return response.ErrWithDetails(c, http.StatusUnprocessableEntity, response.CodeUnprocessableEntity,
			"Some rules cannot be saved; nothing was changed", details)
	}
	if err != nil {
		return h.respondStackPermissionError(c, err)
	}

	for _, saved := range changes.Added {
		h.auditStackPermission(c, security.EventPermissionAdded, changes.Role, saved)
	}
	for _, removed := range changes.Removed {
		h.auditStackPermission(c, security.EventPermissionRemoved, changes.Role, removed)
	}

	var rules []usermodel.ServerRoleStackPermission
	if err := h.db.Where("role_id = ?", roleID).Find(&rules).Error; err != nil {
		return response.Internal(c, "failed to fetch role stack permissions")
	}
	result := make([]StackPermissionRule, len(rules))
	for i, rule := range rules {
		result[i] = StackPermissionRule{
			ID:           rule.ID,
			ServerID:     rule.ServerID,
			PermissionID: rule.PermissionID,
			StackPattern: rule.StackPattern,
			IsStackBased: true,
		}
	}
	return response.OK(c, result)
}

func (h *APIHandler) respondStackPermissionError(c echo.Context, err error) error {
	switch {
	case errors.Is(err, ErrRoleNotFound):
		return response.NotFound(c, "role not found")
	case errors.Is(err, ErrStackPermissionNotFound):
		return response.NotFound(c, "permission not found")
	case errors.Is(err, ErrAdminRoleStackPermissions),
		errors.Is(err, ErrAPIKeyOnlyRolePermission),
		errors.Is(err, ErrStackPermissionServerMissing),
		errors.Is(err, ErrDuplicateStackPermission),
		errors.Is(err, ErrStackPermissionFieldsRequired),
		errors.Is(err, apikey.ErrScopeStackPatternRequired),
		errors.Is(err, apikey.ErrScopeStackPatternTooLong),
		errors.Is(err, apikey.ErrScopeStackPatternInvalidChars):
		return response.BadRequest(c, err.Error())
	default:
		h.rbacSvc.logger.Error("role stack permission request failed", zap.String("path", c.Path()), zap.Error(err))
		return response.Internal(c, "Failed to save role stack permissions")
	}
}

func (h *APIHandler) auditStackPermission(c echo.Context, event string, role usermodel.Role, rule SavedRoleStackPermission) {
	actorUserID, _ := session.GetCurrentUserID(c)
	actorUsername := ""
	if actorUser, _ := session.LoadCurrentUser(c, h.db); actorUser != nil {
		actorUsername = actorUser.Username
	}
	h.auditService.LogRBACEvent(
		event,
		actorUserID,
		actorUsername,
		security.TargetTypePermission,
		rule.Rule.ID,
		rule.PermissionName,
		c.RealIP(),
		map[string]any{
			"role_id":       role.ID,
			"role_name":     role.Name,
			"server_id":     rule.Rule.ServerID,
			"server_name":   rule.ServerName,
			"stack_pattern": rule.Rule.StackPattern,
		},
	)
}

func (h *APIHandler) DeleteRoleStackPermission(c echo.Context) error {
	roleID, err := echoparams.ParseUintParam(c, "roleId")
	if err != nil {
		return err
	}

	permissionID, err := echoparams.ParseUintParam(c, "permissionId")
	if err != nil {
		return err
	}

	var role usermodel.Role
	if err := h.db.First(&role, roleID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return response.NotFound(c, "role not found")
		}
		return response.Internal(c, "failed to load role")
	}

	if role.IsAdmin {
		return response.BadRequest(c, "cannot manage server permissions for admin role")
	}

	stackPermission, err := h.rbacSvc.DeleteRoleStackPermission(roleID, permissionID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return response.NotFound(c, "permission rule not found")
		}
		return response.Internal(c, "failed to delete role stack permission")
	}

	actorUserID, _ := session.GetCurrentUserID(c)
	actorUser, _ := session.LoadCurrentUser(c, h.db)
	actorUsername := ""
	if actorUser != nil {
		actorUsername = actorUser.Username
	}

	h.auditService.LogRBACEvent(
		security.EventPermissionRemoved,
		actorUserID,
		actorUsername,
		security.TargetTypePermission,
		stackPermission.Rule.ID,
		stackPermission.Rule.Permission.Name,
		c.RealIP(),
		map[string]any{
			"role_id":       role.ID,
			"role_name":     role.Name,
			"server_id":     stackPermission.Rule.ServerID,
			"server_name":   stackPermission.ServerName,
			"stack_pattern": stackPermission.Rule.StackPattern,
		},
	)

	return response.OK(c, MessageData{Message: "Role stack permission deleted successfully"})
}

func (h *APIHandler) ListPermissions(c echo.Context) error {
	permType := c.QueryParam("type")

	query := h.db

	if permType == "role" {
		query = query.Where("is_api_key_only = ?", false)
	}

	var permissions []usermodel.Permission
	if err := query.Find(&permissions).Error; err != nil {
		return response.Internal(c, "Failed to fetch permissions")
	}

	permissionInfos := make([]usermodel.PermissionInfo, len(permissions))
	for i, p := range permissions {
		permissionInfos[i] = usermodel.ToPermissionInfo(p)
	}

	return response.OK(c, ListPermissionsData{Permissions: permissionInfos})
}
