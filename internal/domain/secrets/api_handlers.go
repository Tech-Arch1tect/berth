package secrets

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

type secretsAuditLogger interface {
	Log(event security.LogEvent) error
}

type APIHandler struct {
	service  *Service
	auditSvc secretsAuditLogger
	logger   *zap.Logger
}

func NewAPIHandler(service *Service, auditSvc secretsAuditLogger, logger *zap.Logger) *APIHandler {
	return &APIHandler{service: service, auditSvc: auditSvc, logger: logger}
}

func (h *APIHandler) RegisterProtectedAPIRoutes(reg *authz.Registrar) {
	rule := authz.Stack(permnames.SecretsManage)
	reg.GET("/servers/:serverid/stacks/:stackname/secrets", h.List, rule)
	reg.PUT("/servers/:serverid/stacks/:stackname/secrets/:name", h.Set, rule)
	reg.POST("/servers/:serverid/stacks/:stackname/secrets/:name/generate", h.Generate, rule)
	reg.DELETE("/servers/:serverid/stacks/:stackname/secrets/:name", h.Delete, rule)
}

func (h *APIHandler) List(c echo.Context) error {
	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}
	secrets, err := h.service.List(c.Request().Context(), serverID, stackname)
	if err != nil {
		return h.respondError(c, err)
	}
	return response.OK(c, ListSecretsData{Secrets: secrets})
}

func (h *APIHandler) Set(c echo.Context) error {
	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}
	var req SetSecretRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}
	name := c.Param("name")
	return h.change(c, security.EventStackSecretSet, serverID, stackname, name,
		h.service.Set(c.Request().Context(), serverID, stackname, name, req.Value))
}

func (h *APIHandler) Generate(c echo.Context) error {
	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}
	var settings GenerateSecretRequest
	if err := c.Bind(&settings); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "Invalid request format")
	}
	name := c.Param("name")
	return h.change(c, security.EventStackSecretGenerated, serverID, stackname, name,
		h.service.Generate(c.Request().Context(), serverID, stackname, name, settings))
}

func (h *APIHandler) Delete(c echo.Context) error {
	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}
	name := c.Param("name")
	return h.change(c, security.EventStackSecretDeleted, serverID, stackname, name,
		h.service.Delete(c.Request().Context(), serverID, stackname, name))
}

func (h *APIHandler) change(c echo.Context, event string, serverID uint, stackname, name string, err error) error {
	if err != nil {
		return h.respondError(c, err)
	}
	p, perr := authz.RequirePrincipal(c)
	if perr != nil {
		return perr
	}
	actorID := p.UserID()
	_ = h.auditSvc.Log(security.LogEvent{
		EventType:      event,
		Success:        true,
		ActorUserID:    &actorID,
		ActorUsername:  session.ResolveUsername(c),
		ActorIP:        c.RealIP(),
		ActorUserAgent: c.Request().UserAgent(),
		TargetType:     security.TargetTypeStackSecret,
		TargetName:     name,
		ServerID:       &serverID,
		StackName:      stackname,
	})
	return c.NoContent(http.StatusNoContent)
}

func (h *APIHandler) respondError(c echo.Context, err error) error {
	var rejected *AgentRejectedError
	switch {
	case errors.As(err, &rejected):
		return response.BadRequest(c, rejected.Reason)
	case errors.Is(err, ErrSecretNotFound):
		return response.NotFound(c, "Secret or stack not found")
	default:
		h.logger.Error("stack secret request failed", zap.String("path", c.Path()), zap.Error(err))
		return response.Internal(c, "Internal server error")
	}
}
