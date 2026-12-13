package schedules

import (
	"errors"
	"time"

	"berth/internal/domain/authz"
	"berth/internal/domain/security"
	"berth/internal/domain/session"
	"berth/internal/pkg/echoparams"
	"berth/internal/pkg/response"
	"berth/internal/pkg/validation"

	"github.com/labstack/echo/v4"
	"go.uber.org/zap"
)

type scheduleAuditLogger interface {
	LogScheduledJobEvent(eventType string, actorUserID uint, actorUsername string, jobID uint, jobName string, ip string, metadata map[string]any) error
}

type APIHandler struct {
	service  *Service
	auditSvc scheduleAuditLogger
	logger   *zap.Logger
}

func NewAPIHandler(service *Service, auditSvc scheduleAuditLogger, logger *zap.Logger) *APIHandler {
	return &APIHandler{service: service, auditSvc: auditSvc, logger: logger}
}

func (h *APIHandler) List(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	jobs, err := h.service.List(c.Request().Context(), p)
	if err != nil {
		return h.respondError(c, err)
	}
	return response.OK(c, jobs)
}

func (h *APIHandler) NextRuns(c echo.Context) error {
	if _, err := authz.RequirePrincipal(c); err != nil {
		return err
	}
	runs, err := NextRuns(c.QueryParam("cron_expression"), c.QueryParam("timezone"), time.Now())
	if err != nil {
		return response.BadRequest(c, err.Error())
	}
	return response.OK(c, NextRunsData{NextRuns: runs})
}

func (h *APIHandler) Get(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	id, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}
	job, err := h.service.Get(c.Request().Context(), p, id)
	if err != nil {
		return h.respondError(c, err)
	}
	return response.OK(c, job)
}

func (h *APIHandler) GetRun(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	id, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}
	runID, err := echoparams.ParseUintParam(c, "runid")
	if err != nil {
		return err
	}
	run, err := h.service.GetRun(c.Request().Context(), p, id, runID)
	if err != nil {
		return h.respondError(c, err)
	}
	return response.OK(c, run)
}

func (h *APIHandler) ListRuns(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	id, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}
	var req RunListRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}
	runs, total, err := h.service.ListRuns(c.Request().Context(), p, id, req)
	if err != nil {
		return h.respondError(c, err)
	}
	totalCount := int(total)
	return response.Paginated(c, runs, response.Meta{Page: &req.Page, PageSize: &req.PerPage, TotalCount: &totalCount})
}

func (h *APIHandler) GetStepOutput(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	id, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}
	runID, err := echoparams.ParseUintParam(c, "runid")
	if err != nil {
		return err
	}
	stepID, err := echoparams.ParseUintParam(c, "stepid")
	if err != nil {
		return err
	}
	output, err := h.service.GetStepOutput(c.Request().Context(), p, id, runID, stepID)
	if err != nil {
		return h.respondError(c, err)
	}
	return response.OK(c, *output)
}

func (h *APIHandler) Create(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	var req JobRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}
	job, err := h.service.Create(c.Request().Context(), p, req)
	if err != nil {
		return h.respondError(c, err)
	}
	h.audit(c, p, security.EventScheduledJobCreated, job.ID, job.Name, requestMetadata(req))
	return response.Created(c, *job)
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
	var req JobRequest
	if err := validation.BindAndValidate(c, &req); err != nil {
		return err
	}
	job, err := h.service.Update(c.Request().Context(), p, id, req)
	if err != nil {
		return h.respondError(c, err)
	}
	metadata := requestMetadata(req)
	metadata["owner_user_id"] = job.Owner.ID
	h.audit(c, p, security.EventScheduledJobUpdated, job.ID, job.Name, metadata)
	return response.OK(c, *job)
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
	job, err := h.service.Delete(c.Request().Context(), p, id)
	if err != nil {
		return h.respondError(c, err)
	}
	targets := make([]map[string]any, 0, len(job.Targets))
	for _, target := range job.Targets {
		targets = append(targets, map[string]any{"server_id": target.ServerID, "stack_name": target.StackName})
	}
	h.audit(c, p, security.EventScheduledJobDeleted, job.ID, job.Name, map[string]any{
		"targets":       targets,
		"owner_user_id": job.OwnerUserID,
	})
	return response.OK(c, DeleteResponse{Message: "Scheduled job deleted"})
}

func (h *APIHandler) Pause(c echo.Context) error {
	return h.setPaused(c, true)
}

func (h *APIHandler) Resume(c echo.Context) error {
	return h.setPaused(c, false)
}

func (h *APIHandler) RunNow(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	id, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}
	job, run, err := h.service.RunNow(c.Request().Context(), p, id)
	if err != nil {
		return h.respondError(c, err)
	}
	h.audit(c, p, security.EventScheduledJobRunStarted, job.ID, job.Name, map[string]any{"run_id": run.ID, "owner_user_id": job.OwnerUserID})
	return response.Created(c, *run)
}

func (h *APIHandler) setPaused(c echo.Context, paused bool) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	id, err := echoparams.ParseUintParam(c, "id")
	if err != nil {
		return err
	}
	change, event := h.service.Resume, security.EventScheduledJobResumed
	if paused {
		change, event = h.service.Pause, security.EventScheduledJobPaused
	}
	job, err := change(c.Request().Context(), p, id)
	if err != nil {
		return h.respondError(c, err)
	}
	h.audit(c, p, event, job.ID, job.Name, map[string]any{"owner_user_id": job.Owner.ID})
	return response.OK(c, *job)
}

func (h *APIHandler) audit(c echo.Context, p authz.Principal, event string, jobID uint, jobName string, metadata map[string]any) {
	if err := h.auditSvc.LogScheduledJobEvent(event, p.UserID(), session.ResolveUsername(c), jobID, jobName, c.RealIP(), metadata); err != nil {
		h.logger.Error("failed to audit scheduled job change", zap.String("event", event), zap.Uint("job_id", jobID), zap.Error(err))
	}
}

func requestMetadata(req JobRequest) map[string]any {
	targets := make([]map[string]any, 0, len(req.Targets))
	for _, target := range req.Targets {
		targets = append(targets, map[string]any{"server_id": target.ServerID, "stack_name": target.StackName})
	}
	return map[string]any{
		"targets":         targets,
		"cron_expression": req.CronExpression,
		"timezone":        req.Timezone,
		"window_end":      req.WindowEnd,
	}
}

func (h *APIHandler) respondError(c echo.Context, err error) error {
	switch {
	case errors.Is(err, ErrJobNotFound):
		return response.NotFound(c, "Scheduled job not found")
	case errors.Is(err, ErrRunNotFound):
		return response.NotFound(c, "Run not found")
	case errors.Is(err, ErrStepNotFound), errors.Is(err, ErrStepHasNoOutput), errors.Is(err, ErrStepOutputRemoved):
		return response.NotFound(c, err.Error())
	case errors.Is(err, ErrJobNotPermitted), errors.Is(err, ErrJobNotEditable), errors.Is(err, ErrJobNotOperable), errors.Is(err, ErrStepOutputHidden):
		return response.Forbidden(c, err.Error())
	case errors.Is(err, ErrJobRunInProgress):
		return response.Conflict(c, err.Error())
	case errors.Is(err, ErrInvalidCron), errors.Is(err, ErrCronNeverRuns), errors.Is(err, ErrInvalidTimezone), errors.Is(err, ErrInvalidWindowEnd),
		errors.Is(err, ErrDestinationMissing):
		return response.BadRequest(c, err.Error())
	default:
		h.logger.Error("scheduled job request failed", zap.String("path", c.Path()), zap.Error(err))
		return response.Internal(c, "Internal server error")
	}
}
