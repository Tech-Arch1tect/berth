package notifications

import (
	"berth/internal/domain/authz"
	"berth/internal/domain/rbac/permnames"
)

func (h *APIHandler) RegisterProtectedAPIRoutes(reg *authz.Registrar) {
	reg.GET("/notification-destinations", h.ListOptions, authz.APIKeyDenied())
}

func (h *APIHandler) RegisterAdminAPIRoutes(reg *authz.Registrar) {
	read := authz.Admin(permnames.AdminServersRead).WithoutAPIKeys()
	write := authz.Admin(permnames.AdminServersWrite).WithoutAPIKeys()
	reg.GET("/notification-destinations", h.List, read)
	reg.POST("/notification-destinations", h.Create, write)
	reg.PUT("/notification-destinations/:id", h.Update, write)
	reg.DELETE("/notification-destinations/:id", h.Delete, write)
	reg.POST("/notification-destinations/:id/test", h.Test, write)
}
