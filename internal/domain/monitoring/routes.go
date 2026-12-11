package monitoring

import (
	"berth/internal/domain/authz"
	"berth/internal/domain/rbac/permnames"

	"github.com/labstack/echo/v4"
)

func (h *APIHandler) RegisterPublicAPIRoutes(reg *authz.Registrar, refuse echo.HandlerFunc) {
	reg.GET("", h.report(refuse), authz.Public())
}

func (h *APIHandler) RegisterAdminAPIRoutes(reg *authz.Registrar) {
	read := authz.Admin(permnames.AdminServersRead).WithoutAPIKeys()
	write := authz.Admin(permnames.AdminServersWrite).WithoutAPIKeys()
	reg.GET("/monitoring-tokens", h.ListTokens, read)
	reg.POST("/monitoring-tokens", h.CreateToken, write)
	reg.DELETE("/monitoring-tokens/:id", h.RevokeToken, write)
}
