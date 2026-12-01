package composegrants

import (
	"berth/internal/domain/authz"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/pkg/echoparams"

	"github.com/labstack/echo/v4"
)

func (h *APIHandler) RegisterAdminAPIRoutes(reg *authz.Registrar) {
	reg.GET("/servers/:serverid/compose-grants", h.Overview, authz.Admin(permnames.AdminServersRead).WithListScope())
	reg.GET("/servers/:serverid/stacks/:stackname/compose-grants", h.Get, authz.Resolved(adminOfStack(permnames.AdminServersRead)))
	reg.PUT("/servers/:serverid/stacks/:stackname/compose-grants", h.Put, authz.Resolved(adminOfStack(permnames.AdminServersWrite)))
}

func adminOfStack(adminPerm string) func(echo.Context) ([]authz.Requirement, error) {
	return func(c echo.Context) ([]authz.Requirement, error) {
		serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
		if err != nil {
			return nil, err
		}
		return []authz.Requirement{
			{Kind: authz.KindAdmin, Permission: adminPerm},
			{Kind: authz.KindStack, Permission: permnames.StacksRead, ServerID: serverID, Stack: stackname},
		}, nil
	}
}
