package composegrants

import (
	"berth/internal/domain/authz"
	"berth/internal/domain/security"
	"berth/internal/domain/server"
	"berth/internal/domain/session"
	"berth/internal/pkg/echoparams"
	"berth/internal/pkg/response"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/labstack/echo/v4"
	"go.uber.org/zap"
	"gorm.io/gorm"
)

type auditLogger interface {
	Log(event security.LogEvent) error
}

type APIHandler struct {
	service  *Service
	auditSvc auditLogger
	logger   *zap.Logger
}

func NewAPIHandler(service *Service, auditSvc auditLogger, logger *zap.Logger) *APIHandler {
	return &APIHandler{service: service, auditSvc: auditSvc, logger: logger}
}

func (h *APIHandler) Overview(c echo.Context) error {
	serverID, err := echoparams.ParseUintParam(c, "serverid")
	if err != nil {
		return err
	}
	scope, ok := authz.GetScopeSet(c)
	if !ok {
		return response.Internal(c, "Internal server error")
	}
	overview, err := h.service.Overview(c.Request().Context(), serverID, func(stackname string) bool {
		return scope.AllowsStack(serverID, stackname)
	})
	if err != nil {
		return h.respondError(c, err)
	}
	return response.OK(c, overview)
}

func (h *APIHandler) Get(c echo.Context) error {
	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}
	status, err := h.service.Get(c.Request().Context(), serverID, stackname)
	if err != nil {
		return h.respondError(c, err)
	}
	return response.OK(c, status)
}

func (h *APIHandler) Put(c echo.Context) error {
	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return err
	}
	decoder := json.NewDecoder(c.Request().Body)
	decoder.DisallowUnknownFields()
	var grants Grants
	if err := decoder.Decode(&grants); err != nil {
		return response.BadRequest(c, "Invalid grants document: "+err.Error())
	}
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	ctx := c.Request().Context()
	before, err := h.service.Get(ctx, serverID, stackname)
	var rejected *AgentRejectedError
	if err != nil && !errors.As(err, &rejected) {
		return h.respondError(c, err)
	}
	status, setErr := h.service.Set(ctx, serverID, stackname, grants)

	actorID := p.UserID()
	event := security.LogEvent{
		EventType:      security.EventStackComposeGrantsUpdated,
		Success:        setErr == nil,
		ActorUserID:    &actorID,
		ActorUsername:  session.ResolveUsername(c),
		ActorIP:        c.RealIP(),
		ActorUserAgent: c.Request().UserAgent(),
		TargetType:     security.TargetTypeStack,
		TargetName:     stackname,
		ServerID:       &serverID,
		StackName:      stackname,
		Metadata:       map[string]any{"requested": grants},
	}
	if err == nil {
		event.Metadata["before"] = before.Grants
	}
	if setErr != nil {
		event.FailureReason = setErr.Error()
	}
	if logErr := h.auditSvc.Log(event); logErr != nil {
		h.logger.Error("failed to audit compose grants change", zap.Error(logErr))
	}
	if setErr != nil {
		return h.respondError(c, setErr)
	}
	return response.OK(c, status)
}

func (h *APIHandler) respondError(c echo.Context, err error) error {
	var rejected *AgentRejectedError
	switch {
	case errors.As(err, &rejected) && rejected.Status == http.StatusUnprocessableEntity:
		return response.UnprocessableEntity(c, rejected.Reason)
	case errors.As(err, &rejected):
		return response.BadRequest(c, rejected.Reason)
	case errors.Is(err, ErrStackNotFound):
		return response.NotFound(c, "Stack not found")
	case errors.Is(err, gorm.ErrRecordNotFound):
		return response.NotFound(c, "Server not found")
	case errors.Is(err, server.ErrServerInactive):
		return response.Conflict(c, "Server is not active")
	default:
		h.logger.Error("compose grants request failed", zap.String("path", c.Path()), zap.Error(err))
		return response.Internal(c, "Internal server error")
	}
}
