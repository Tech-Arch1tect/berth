package monitoring

import (
	"errors"

	"berth/internal/domain/authz"
	"berth/internal/domain/security"
	"berth/internal/domain/session"
	"berth/internal/pkg/echoparams"
	"berth/internal/pkg/response"
	"berth/internal/pkg/validation"

	"github.com/labstack/echo/v4"
)

type securityAuditor interface {
	LogMonitoringTokenEvent(eventType string, actorUserID uint, actorUsername string, tokenID uint, tokenName string, ip string) error
}

type APIHandler struct {
	service     *Service
	securityLog securityAuditor
}

func NewAPIHandler(service *Service, securityLog securityAuditor) *APIHandler {
	return &APIHandler{service: service, securityLog: securityLog}
}

func (h *APIHandler) report(refuse echo.HandlerFunc) echo.HandlerFunc {
	return func(c echo.Context) error {
		if !h.service.Admits(c.Request().Context(), c.Request().Header.Get(echo.HeaderAuthorization)) {
			return refuse(c)
		}
		report, err := h.service.Report(c.Request().Context())
		if err != nil {
			return response.Internal(c, "failed to build the monitoring report")
		}
		return response.OK(c, report)
	}
}

func (h *APIHandler) ListTokens(c echo.Context) error {
	list, err := h.service.List(c.Request().Context())
	if err != nil {
		return response.Internal(c, err.Error())
	}
	return response.OK(c, list)
}

func (h *APIHandler) CreateToken(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	var req CreateTokenRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}
	if err := req.Validate(); err != nil {
		return response.BadRequest(c, err.Error())
	}
	username := session.ResolveUsername(c)
	created, err := h.service.Create(c.Request().Context(), req.Name, p.UserID(), username)
	if err != nil {
		if errors.Is(err, ErrMonitoringOff) {
			return response.Conflict(c, err.Error())
		}
		return response.Internal(c, err.Error())
	}
	_ = h.securityLog.LogMonitoringTokenEvent(security.EventMonitoringTokenCreated, p.UserID(), username, created.Token.ID, created.Token.Name, c.RealIP())
	return response.Created(c, created)
}

func (h *APIHandler) RevokeToken(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	id, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}
	token, err := h.service.Revoke(c.Request().Context(), id)
	if err != nil {
		if errors.Is(err, ErrTokenNotFound) {
			return response.NotFound(c, err.Error())
		}
		return response.Internal(c, err.Error())
	}
	_ = h.securityLog.LogMonitoringTokenEvent(security.EventMonitoringTokenRevoked, p.UserID(), session.ResolveUsername(c), token.ID, token.Name, c.RealIP())
	return response.OK(c, RevokeResponse{Message: "Monitoring token revoked"})
}
