package operations

import (
	"encoding/json"
	"net/http"
	"slices"

	"berth/internal/domain/authz"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/pkg/echoparams"

	"github.com/labstack/echo/v4"
)

func permissionForCommand(command string) string {
	switch command {
	case "create-archive", "extract-archive":
		return permnames.FilesWrite
	case "create-backup":
		return permnames.BackupsManage
	case "restore-backup":
		return permnames.BackupsRestore
	default:
		return permnames.StacksManage
	}
}

func operationRequirement(c echo.Context) ([]authz.Requirement, error) {
	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return nil, err
	}

	var req OperationRequest
	if err := json.NewDecoder(c.Request().Body).Decode(&req); err != nil {
		return nil, echo.NewHTTPError(http.StatusBadRequest, "invalid request body")
	}

	reqs := []authz.Requirement{{
		Kind:       authz.KindStack,
		Permission: permissionForCommand(req.Command),
		ServerID:   serverID,
		Stack:      stackname,
	}}
	if stopsContainers(req) {
		reqs = append(reqs, authz.Requirement{Kind: authz.KindStack, Permission: permnames.StacksManage, ServerID: serverID, Stack: stackname})
	}
	return reqs, nil
}

func stopsContainers(req OperationRequest) bool {
	if req.Command != "create-backup" && req.Command != "restore-backup" {
		return false
	}
	return slices.ContainsFunc(req.Options, func(option string) bool {
		return option == "--stop" || option == "--pause"
	})
}

func (h *StreamHandler) streamRequirement(c echo.Context) ([]authz.Requirement, error) {
	serverID, stackname, err := echoparams.GetServerIDAndStackName(c)
	if err != nil {
		return nil, err
	}
	operationID := c.Param("operationId")
	if operationID == "" {
		return nil, echo.NewHTTPError(http.StatusBadRequest, "operationId is required")
	}

	perm := permnames.StacksManage
	if log, err := h.service.auditSvc.FindOperationLogByOperationID(operationID); err == nil &&
		log.ServerID == serverID && log.StackName == stackname {
		perm = permissionForCommand(log.Command)
	}

	return []authz.Requirement{{
		Kind:       authz.KindStack,
		Permission: perm,
		ServerID:   serverID,
		Stack:      stackname,
	}}, nil
}
