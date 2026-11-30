package backups

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"berth/internal/domain/authz"
	"berth/internal/domain/server"

	"github.com/labstack/echo/v4"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
)

type answeringAgent struct {
	status int
	body   string
}

func (a answeringAgent) reply() (*http.Response, error) {
	return &http.Response{StatusCode: a.status, Body: io.NopCloser(strings.NewReader(a.body))}, nil
}

func (a answeringAgent) MakeRequest(context.Context, *server.Server, string, string, any) (*http.Response, error) {
	return a.reply()
}

func (a answeringAgent) MakeLongRequest(context.Context, *server.Server, string, string, any) (*http.Response, error) {
	return a.reply()
}

func (a answeringAgent) MakeReadRequest(context.Context, *server.Server, string, string, any) (*http.Response, error) {
	return a.reply()
}

func (a answeringAgent) MakeStreamRequest(context.Context, *server.Server, string, string, any) (*http.Response, error) {
	return a.reply()
}

type enabledServer struct{}

func (enabledServer) GetServer(uint) (*server.Server, error) {
	return &server.Server{BackupsEnabled: true, BackupPassword: "secret"}, nil
}

func (enabledServer) GetActiveServerForUser(context.Context, uint, authz.Principal) (*server.Server, error) {
	return &server.Server{BackupsEnabled: true, BackupPassword: "secret"}, nil
}

type allowEverything struct{}

func (allowEverything) HasStackPermission(authz.Principal, uint, string, string) (bool, error) {
	return true, nil
}

func (allowEverything) HasServerPermission(authz.Principal, uint, string) (bool, error) {
	return true, nil
}

func backupRouteErrors(agent answeringAgent) map[string]error {
	service := NewService(agent, enabledServer{}, allowEverything{}, nil, zap.NewNop())
	ctx, p := context.Background(), authz.NewPrincipal(1, true, nil)
	_, show := service.GetBackup(ctx, p, 1, "web", "nope")
	_, remove := service.DeleteBackup(ctx, p, 1, "web", "nope")
	_, files := service.ListBackupFiles(ctx, p, 1, "web", "nope", "stack-directory", "/")
	_, download := service.DownloadBackupFiles(ctx, p, 1, "web", "nope", "stack-directory", []string{"/"})
	return map[string]error{"show": show, "delete": remove, "files": files, "download": download}
}

func TestBackupRoutesPassOnTheAgentsRejection(t *testing.T) {
	for route, err := range backupRouteErrors(answeringAgent{status: http.StatusBadRequest, body: `{"error":"Invalid backup id"}`}) {
		require.True(t, errors.Is(err, ErrBackupRequestRejected), "%s: got %v", route, err)
		require.Contains(t, err.Error(), "Invalid backup id", route)
	}
}

func TestBackupRoutesStillReportAMissingBackup(t *testing.T) {
	for route, err := range backupRouteErrors(answeringAgent{status: http.StatusNotFound, body: `{"error":"not found"}`}) {
		require.True(t, errors.Is(err, ErrBackupNotFound), "%s: got %v", route, err)
		require.False(t, errors.Is(err, ErrBackupRequestRejected), route)
	}
}

func TestBackupHandlersAnswerBadRequestForTheAgentsRejection(t *testing.T) {
	service := NewService(answeringAgent{status: http.StatusBadRequest, body: `{"error":"Invalid backup id"}`}, enabledServer{}, allowEverything{}, nil, zap.NewNop())
	handler := NewAPIHandler(service, nil)
	for route, call := range map[string]echo.HandlerFunc{
		"show":     handler.GetBackup,
		"delete":   handler.DeleteBackup,
		"files":    handler.ListBackupFiles,
		"download": handler.DownloadBackupFiles,
	} {
		e := echo.New()
		recorder := httptest.NewRecorder()
		c := e.NewContext(httptest.NewRequest(http.MethodGet, "/?component=stack-directory&path=/", nil), recorder)
		c.SetParamNames("serverid", "stackname", "backupid")
		c.SetParamValues("1", "web", "nope")
		authz.SetPrincipal(c, authz.NewPrincipal(1, true, nil))
		require.NoError(t, call(c), route)
		require.Equal(t, http.StatusBadRequest, recorder.Code, "%s: %s", route, recorder.Body.String())
		require.Contains(t, recorder.Body.String(), "Invalid backup id", route)
	}
}

func TestBackupBrowseAndDownloadAnswerForbiddenForSecrets(t *testing.T) {
	service := NewService(answeringAgent{status: http.StatusForbidden, body: `{"error":"secrets cannot be browsed or downloaded"}`}, enabledServer{}, allowEverything{}, nil, zap.NewNop())
	handler := NewAPIHandler(service, nil)
	for route, call := range map[string]echo.HandlerFunc{
		"files":    handler.ListBackupFiles,
		"download": handler.DownloadBackupFiles,
	} {
		recorder := httptest.NewRecorder()
		c := echo.New().NewContext(httptest.NewRequest(http.MethodGet, "/?component=secrets&path=/", nil), recorder)
		c.SetParamNames("serverid", "stackname", "backupid")
		c.SetParamValues("1", "web", "run")
		authz.SetPrincipal(c, authz.NewPrincipal(1, true, nil))
		require.NoError(t, call(c), route)
		require.Equal(t, http.StatusForbidden, recorder.Code, "%s: %s", route, recorder.Body.String())
		require.Contains(t, recorder.Body.String(), "secrets cannot be browsed or downloaded", route)
	}
}
