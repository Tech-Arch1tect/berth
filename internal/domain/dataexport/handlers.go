package dataexport

import (
	"berth/internal/domain/authz"
	"berth/internal/pkg/response"
	"berth/internal/pkg/validation"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"time"

	"github.com/labstack/echo/v4"
	"go.uber.org/zap"
)

type Handler struct {
	logger  *zap.Logger
	service *Service
	restart func()
}

func NewHandler(logger *zap.Logger, service *Service, restart func()) *Handler {
	return &Handler{
		logger:  logger,
		service: service,
		restart: restart,
	}
}

func (h *Handler) Export(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	userID := p.UserID()

	if !p.IsAdmin() {
		h.logger.Warn("unauthorized export attempt",
			zap.Uint("user_id", userID),
		)
		return echo.NewHTTPError(http.StatusForbidden, "Admin access required")
	}

	var request ExportRequest
	if err := validation.BindAndValidate(c, &request); err != nil {
		h.logger.Warn("export request rejected",
			zap.Uint("user_id", userID),
			zap.Error(err),
		)
		return err
	}
	password := request.Password

	h.logger.Info("starting data export",
		zap.Uint("user_id", userID),
	)

	encryptedData, err := h.service.ExportData(password)
	if err != nil {
		h.logger.Error("failed to export data",
			zap.Error(err),
			zap.Uint("user_id", userID),
		)
		return echo.NewHTTPError(http.StatusInternalServerError, "Export failed")
	}

	filename := fmt.Sprintf("berth-backup-%d.json", time.Now().Unix())

	c.Response().Header().Set("Content-Type", "application/octet-stream")
	c.Response().Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=\"%s\"", filename))
	c.Response().Header().Set("Content-Length", strconv.Itoa(len(encryptedData)))

	h.logger.Info("data export completed successfully",
		zap.Uint("user_id", userID),
		zap.String("filename", filename),
		zap.Int("file_size", len(encryptedData)),
	)

	return c.Blob(http.StatusOK, "application/octet-stream", encryptedData)
}

func (h *Handler) Import(c echo.Context) error {
	p, err := authz.RequirePrincipal(c)
	if err != nil {
		return err
	}
	userID := p.UserID()

	if !p.IsAdmin() {
		h.logger.Warn("unauthorized import attempt",
			zap.Uint("user_id", userID),
		)
		return echo.NewHTTPError(http.StatusForbidden, "Admin access required")
	}

	password := c.FormValue("password")
	if password == "" {
		h.logger.Warn("import attempted without password",
			zap.Uint("user_id", userID),
		)
		return echo.NewHTTPError(http.StatusBadRequest, "Password is required")
	}

	file, err := c.FormFile("backup_file")
	if err != nil {
		h.logger.Error("failed to get backup file from request",
			zap.Error(err),
			zap.Uint("user_id", userID),
		)
		return echo.NewHTTPError(http.StatusBadRequest, "Backup file is required")
	}

	src, err := file.Open()
	if err != nil {
		h.logger.Error("failed to open backup file",
			zap.Error(err),
			zap.Uint("user_id", userID),
		)
		return echo.NewHTTPError(http.StatusBadRequest, "Failed to read backup file")
	}
	defer src.Close()

	encryptedData, err := io.ReadAll(src)
	if err != nil {
		h.logger.Error("failed to read backup file contents",
			zap.Error(err),
			zap.Uint("user_id", userID),
		)
		return echo.NewHTTPError(http.StatusBadRequest, "Failed to read backup file")
	}

	h.logger.Info("starting data import",
		zap.Uint("user_id", userID),
		zap.String("filename", file.Filename),
		zap.Int("file_size", len(encryptedData)),
	)

	summary, err := h.service.ImportData(encryptedData, password)
	for _, refusal := range importRefusals {
		if errors.Is(err, refusal) {
			h.logger.Warn("import refused",
				zap.Error(err),
				zap.Uint("user_id", userID),
			)
			return echo.NewHTTPError(http.StatusBadRequest, refusal.Error())
		}
	}
	if err != nil {
		h.logger.Error("failed to import data",
			zap.Error(err),
			zap.Uint("user_id", userID),
		)
		return echo.NewHTTPError(http.StatusInternalServerError, "Import failed. Nothing was changed")
	}
	h.restart()

	h.logger.Info("data import completed successfully",
		zap.Uint("user_id", userID),
		zap.Any("summary", summary),
	)

	return response.OK(c, ImportData{Summary: summary})
}
