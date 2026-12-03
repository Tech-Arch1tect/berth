package stack

import (
	"berth/internal/domain/authz"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/domain/security"
	"berth/internal/domain/session"
	"berth/internal/pkg/echoparams"
	"berth/internal/pkg/response"
	"berth/internal/pkg/validation"
	"errors"
	"net/http"

	"github.com/labstack/echo/v4"
	"go.uber.org/zap"
)

type stackAuditLogger interface {
	LogStackEvent(eventType string, actorUserID uint, actorUsername string, serverID uint, stackName, ip string, metadata map[string]any) error
}

func (h *APIHandler) respondServiceError(c echo.Context, err error) error {
	var rejected *ComposeRejectedError
	var unavailable *StackNameUnavailableError
	switch {
	case errors.As(err, &rejected):
		return response.Err(c, http.StatusUnprocessableEntity, response.CodeUnprocessableEntity, rejected.Reason)
	case errors.As(err, &unavailable):
		return response.Conflict(c, unavailable.Reason)
	case errors.Is(err, ErrPermissionDenied):
		return response.Forbidden(c, "Insufficient permissions")
	case errors.Is(err, ErrStackAlreadyExists):
		return response.Conflict(c, "Stack already exists")
	case errors.Is(err, ErrInvalidStackName):
		return response.BadRequest(c, "Invalid stack name")
	case errors.Is(err, ErrStackNotFound):
		return response.NotFound(c, "Stack not found")
	default:
		h.logger.Error("stack request failed",
			zap.String("path", c.Path()),
			zap.Error(err),
		)
		return response.Internal(c, "Internal server error")
	}
}

type APIHandler struct {
	service      *Service
	logger       *zap.Logger
	auditService stackAuditLogger
}

func NewAPIHandler(service *Service, logger *zap.Logger, auditService stackAuditLogger) *APIHandler {
	return &APIHandler{
		service:      service,
		logger:       logger,
		auditService: auditService,
	}
}

func (h *APIHandler) ListServerStacks(c echo.Context) error {
	serverID, err := echoparams.ParseUintParam(c, "serverid")
	if err != nil {
		return err
	}

	scope, ok := authz.GetScopeSet(c)
	if !ok {
		return response.Internal(c, "Failed to list stacks")
	}

	stacks, err := h.service.ListStacksForServer(c.Request().Context(), serverID, scope)
	if err != nil {
		return h.respondServiceError(c, err)
	}

	return response.OK(c, ListStacksData{Stacks: stacks})
}

func (h *APIHandler) CreateStack(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}

	serverID, err := echoparams.ParseUintParam(c, "serverid")
	if err != nil {
		return err
	}

	var req CreateStackRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}

	h.logger.Debug("creating stack via API",
		zap.Uint("user_id", p.UserID()),
		zap.Uint("server_id", serverID),
		zap.String("stack_name", req.Name),
	)

	stack, err := h.service.CreateStack(c.Request().Context(), p, serverID, req.Name)
	if err != nil {
		return h.respondServiceError(c, err)
	}

	username := session.ResolveUsername(c)

	h.auditService.LogStackEvent(
		security.EventStackCreated,
		p.UserID(),
		username,
		serverID,
		req.Name,
		c.RealIP(),
		nil,
	)

	return response.Created(c, CreateStackData{
		Stack:   stack,
		Message: "Stack created successfully",
	})
}

func (h *APIHandler) GetStackDetails(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}

	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}

	stackDetails, err := h.service.GetStackDetails(c.Request().Context(), p, serverID, stackname)
	if err != nil {
		return h.respondServiceError(c, err)
	}

	return response.OK(c, stackDetails)
}

func (h *APIHandler) GetStackNetworks(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}

	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}

	networks, err := h.service.GetStackNetworks(c.Request().Context(), p, serverID, stackname)
	if err != nil {
		return h.respondServiceError(c, err)
	}

	return response.OK(c, StackNetworksData{Networks: networks})
}

func (h *APIHandler) GetStackVolumes(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}

	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}

	volumes, err := h.service.GetStackVolumes(c.Request().Context(), p, serverID, stackname)
	if err != nil {
		return h.respondServiceError(c, err)
	}

	return response.OK(c, StackVolumesData{Volumes: volumes})
}

func (h *APIHandler) GetContainerImageDetails(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}

	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}

	imageDetails, err := h.service.GetContainerImageDetails(c.Request().Context(), p, serverID, stackname)
	if err != nil {
		return h.respondServiceError(c, err)
	}

	return response.OK(c, StackImagesData{Images: imageDetails})
}

func (h *APIHandler) GetStackEnvironmentVariables(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}

	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}

	unmask := c.QueryParam("unmask") == "true"

	h.logger.Debug("fetching stack environment variables",
		zap.Uint("user_id", p.UserID()),
		zap.Uint("server_id", serverID),
		zap.String("stack_name", stackname),
		zap.Bool("unmask", unmask),
	)

	environmentVariables, err := h.service.GetStackEnvironmentVariables(c.Request().Context(), p, serverID, stackname, unmask)
	if err != nil {
		return h.respondServiceError(c, err)
	}

	if unmask {
		username := session.ResolveUsername(c)

		h.auditService.LogStackEvent(
			security.EventStackSecretsViewed,
			p.UserID(),
			username,
			serverID,
			stackname,
			c.RealIP(),
			map[string]any{
				"unmasked": true,
			},
		)
	}

	h.logger.Debug("returning environment variables",
		zap.Int("service_count", len(environmentVariables)),
		zap.Strings("services", func() []string {
			keys := make([]string, 0, len(environmentVariables))
			for k := range environmentVariables {
				keys = append(keys, k)
			}
			return keys
		}()),
	)

	return response.OK(c, StackEnvironmentData{Services: environmentVariables})
}

func (h *APIHandler) GetStackStats(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}

	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}

	stackStats, err := h.service.GetStackStats(c.Request().Context(), p, serverID, stackname)
	if err != nil {
		return h.respondServiceError(c, err)
	}

	return response.OK(c, *stackStats)
}

func (h *APIHandler) CheckPermissions(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}

	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}

	permissions, err := h.service.authzSvc.StackPermissions(p, serverID, stackname)
	if err != nil {
		return response.Internal(c, "Failed to get user permissions")
	}

	return response.OK(c, StackPermissionsData{Permissions: permissions})
}

func (h *APIHandler) CheckCanCreateStack(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}

	serverID, err := echoparams.ParseUintParam(c, "serverid")
	if err != nil {
		return err
	}

	canCreate, err := h.service.authzSvc.HasServerPermission(p, serverID, permnames.StacksCreate)
	if err != nil {
		return response.Internal(c, "Failed to check permissions")
	}

	return response.OK(c, CanCreateStackData{CanCreate: canCreate})
}

func (h *APIHandler) GetComposeConfig(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}

	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}

	composeConfig, err := h.service.GetComposeConfig(c.Request().Context(), p, serverID, stackname)
	if err != nil {
		return h.respondServiceError(c, err)
	}

	return response.OK(c, composeConfig)
}

func (h *APIHandler) UpdateCompose(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}

	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}

	var req UpdateComposeRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}

	result, err := h.service.UpdateCompose(c.Request().Context(), p, serverID, stackname, &req)
	if err != nil {
		return h.respondServiceError(c, err)
	}

	return response.OK(c, result)
}
