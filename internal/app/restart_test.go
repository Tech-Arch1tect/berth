package app_test

import (
	"net"
	"net/http"
	"testing"
	"time"

	"berth/internal/app"
	"berth/internal/app/apptest"
	"berth/internal/pkg/config"
	"berth/internal/platform/ssl"

	"github.com/stretchr/testify/require"
)

func TestRunRestartsOnTheSamePortAndDatabase(t *testing.T) {
	free, err := net.Listen("tcp", "localhost:0")
	require.NoError(t, err)
	_, port, err := net.SplitHostPort(free.Addr().String())
	require.NoError(t, err)
	require.NoError(t, free.Close())
	certFile, keyFile, err := ssl.NewCertificateManagerIn(t.TempDir()).EnsureCertificates()
	require.NoError(t, err)
	options := &app.AppOptions{
		Config:    apptest.BuildConfig(t, func(cfg *config.Config) { cfg.Server.Port = port }),
		CertFile:  certFile,
		KeyFile:   keyFile,
		Overrides: app.Overrides{Mail: apptest.NewCapturingMailService()},
	}

	for range 2 {
		running := app.NewApp(options)
		restarted := make(chan bool, 1)
		go func() { restarted <- running.Run() }()
		baseURL := apptest.WaitForListener(t, running.Graph().Echo, 5*time.Second)
		client := apptest.NewTLSClient()
		resp, err := client.Get(baseURL + "/")
		require.NoError(t, err)
		require.NoError(t, resp.Body.Close())
		require.Equal(t, http.StatusOK, resp.StatusCode)
		client.CloseIdleConnections()

		running.Graph().Restart <- struct{}{}

		select {
		case restart := <-restarted:
			require.True(t, restart)
		case <-time.After(20 * time.Second):
			t.Fatal("berth did not stop for the restart")
		}
		_, err = client.Get(baseURL + "/")
		require.Error(t, err, "the old server must be gone")
	}
}
