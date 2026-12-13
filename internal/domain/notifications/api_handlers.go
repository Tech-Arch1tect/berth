package notifications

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
	LogNotificationDestinationEvent(eventType string, actorUserID uint, actorUsername string, destinationID uint, destinationName string, ip string, metadata map[string]any) error
}

type APIHandler struct {
	service     *Service
	securityLog securityAuditor
}

func NewAPIHandler(service *Service, securityLog securityAuditor) *APIHandler {
	return &APIHandler{service: service, securityLog: securityLog}
}

func (h *APIHandler) ListOptions(c echo.Context) error {
	options, err := h.service.Options(c.Request().Context())
	if err != nil {
		return response.Internal(c, err.Error())
	}
	return response.OK(c, options)
}

func (h *APIHandler) List(c echo.Context) error {
	list, err := h.service.List(c.Request().Context())
	if err != nil {
		return response.Internal(c, err.Error())
	}
	return response.OK(c, list)
}

func (h *APIHandler) Create(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	var req DestinationRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}
	if err := req.ValidateForCreate(); err != nil {
		return response.BadRequest(c, err.Error())
	}
	created, err := h.service.Create(c.Request().Context(), req, p.UserID())
	if err != nil {
		return respondError(c, err)
	}
	h.audit(c, p, security.EventNotificationDestinationCreated, created.ID, created.Name, nil)
	return response.Created(c, created)
}

func (h *APIHandler) Update(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	id, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}
	var req DestinationRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}
	updated, err := h.service.Update(c.Request().Context(), id, req)
	if err != nil {
		return respondError(c, err)
	}
	h.audit(c, p, security.EventNotificationDestinationUpdated, updated.ID, updated.Name, map[string]any{"webhook_url_changed": req.WebhookURL != ""})
	return response.OK(c, updated)
}

func (h *APIHandler) Delete(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	id, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}
	deleted, err := h.service.Delete(c.Request().Context(), id)
	if err != nil {
		return respondError(c, err)
	}
	h.audit(c, p, security.EventNotificationDestinationDeleted, deleted.ID, deleted.Name, nil)
	return response.OK(c, DeleteResponse{Message: "Notification destination deleted"})
}

func (h *APIHandler) Test(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	id, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}
	username := session.ResolveUsername(c)
	destination, delivery, err := h.service.Test(c.Request().Context(), id, username)
	if err != nil {
		return respondError(c, err)
	}
	h.audit(c, p, security.EventNotificationDestinationTested, destination.ID, destination.Name, map[string]any{"state": delivery.State})
	return response.OK(c, delivery)
}

func (h *APIHandler) audit(c echo.Context, p authz.Principal, eventType string, id uint, name string, metadata map[string]any) {
	_ = h.securityLog.LogNotificationDestinationEvent(eventType, p.UserID(), session.ResolveUsername(c), id, name, c.RealIP(), metadata)
}

func respondError(c echo.Context, err error) error {
	switch {
	case errors.Is(err, ErrDestinationNotFound):
		return response.NotFound(c, err.Error())
	case errors.Is(err, ErrNameTaken):
		return response.Conflict(c, err.Error())
	case errors.Is(err, ErrKindChanged):
		return response.BadRequest(c, err.Error())
	default:
		return response.Internal(c, err.Error())
	}
}
