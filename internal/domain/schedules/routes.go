package schedules

import "berth/internal/domain/authz"

func (h *APIHandler) RegisterProtectedAPIRoutes(reg *authz.Registrar) {
	rule := authz.APIKeyDenied()
	reg.GET("/schedules", h.List, rule)
	reg.POST("/schedules", h.Create, rule)
	reg.GET("/schedules/next-runs", h.NextRuns, rule)
	reg.GET("/schedules/:id", h.Get, rule)
	reg.PUT("/schedules/:id", h.Update, rule)
	reg.DELETE("/schedules/:id", h.Delete, rule)
	reg.POST("/schedules/:id/pause", h.Pause, rule)
	reg.POST("/schedules/:id/resume", h.Resume, rule)
	reg.POST("/schedules/:id/runs", h.RunNow, rule)
	reg.GET("/schedules/:id/runs", h.ListRuns, rule)
	reg.GET("/schedules/:id/runs/:runid", h.GetRun, rule)
	reg.GET("/schedules/:id/runs/:runid/steps/:stepid/output", h.GetStepOutput, rule)
}
