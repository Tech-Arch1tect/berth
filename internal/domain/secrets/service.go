package secrets

import (
	"berth/internal/domain/server"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"time"

	"go.uber.org/zap"
)

var ErrSecretNotFound = errors.New("secret or stack not found")

type AgentRejectedError struct {
	Reason string
}

func (e *AgentRejectedError) Error() string {
	return e.Reason
}

type Secret struct {
	Name      string    `json:"name"`
	UpdatedAt time.Time `json:"updated_at"`
	Path      string    `json:"path"`
}

type ListSecretsData struct {
	Secrets []Secret `json:"secrets"`
}

type SetSecretRequest struct {
	Value string `json:"value"`
}

func (r *SetSecretRequest) Validate() error {
	if r.Value == "" {
		return errors.New("value is required")
	}
	return nil
}

type GenerateSecretRequest struct {
	Length           *int  `json:"length,omitempty"`
	Lowercase        *bool `json:"lowercase,omitempty"`
	Uppercase        *bool `json:"uppercase,omitempty"`
	Digits           *bool `json:"digits,omitempty"`
	Symbols          *bool `json:"symbols,omitempty"`
	ExcludeAmbiguous *bool `json:"exclude_ambiguous,omitempty"`
}

type secretsAgentClient interface {
	MakeRequest(ctx context.Context, server *server.Server, method, endpoint string, payload any) (*http.Response, error)
}

type secretsServerProvider interface {
	GetServer(id uint) (*server.Server, error)
}

type Service struct {
	agentSvc  secretsAgentClient
	serverSvc secretsServerProvider
	logger    *zap.Logger
}

func NewService(agentSvc secretsAgentClient, serverSvc secretsServerProvider, logger *zap.Logger) *Service {
	return &Service{agentSvc: agentSvc, serverSvc: serverSvc, logger: logger}
}

func (s *Service) List(ctx context.Context, serverID uint, stackname string) ([]Secret, error) {
	var data ListSecretsData
	if err := s.call(ctx, serverID, http.MethodGet, endpoint(stackname, ""), nil, &data); err != nil {
		return nil, err
	}
	if data.Secrets == nil {
		data.Secrets = []Secret{}
	}
	return data.Secrets, nil
}

func (s *Service) Set(ctx context.Context, serverID uint, stackname, name, value string) error {
	return s.call(ctx, serverID, http.MethodPut, endpoint(stackname, name), SetSecretRequest{Value: value}, nil)
}

func (s *Service) Generate(ctx context.Context, serverID uint, stackname, name string, settings GenerateSecretRequest) error {
	return s.call(ctx, serverID, http.MethodPost, endpoint(stackname, name)+"/generate", settings, nil)
}

func (s *Service) Delete(ctx context.Context, serverID uint, stackname, name string) error {
	return s.call(ctx, serverID, http.MethodDelete, endpoint(stackname, name), nil, nil)
}

func endpoint(stackname, name string) string {
	path := fmt.Sprintf("/stacks/%s/secrets", url.PathEscape(stackname))
	if name != "" {
		path += "/" + url.PathEscape(name)
	}
	return path
}

func (s *Service) call(ctx context.Context, serverID uint, method, path string, payload any, out any) error {
	srv, err := s.serverSvc.GetServer(serverID)
	if err != nil {
		return fmt.Errorf("failed to get server: %w", err)
	}
	resp, err := s.agentSvc.MakeRequest(ctx, srv, method, path, payload)
	if err != nil {
		return fmt.Errorf("failed to communicate with agent: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	switch {
	case resp.StatusCode == http.StatusNotFound:
		return ErrSecretNotFound
	case resp.StatusCode == http.StatusBadRequest:
		var body struct {
			Error string `json:"error"`
		}
		_ = json.NewDecoder(resp.Body).Decode(&body)
		if body.Error == "" {
			body.Error = "the agent refused the request"
		}
		return &AgentRejectedError{Reason: body.Error}
	case resp.StatusCode >= 300:
		return fmt.Errorf("agent returned status %d", resp.StatusCode)
	}
	if out != nil {
		if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
			return fmt.Errorf("failed to decode agent response: %w", err)
		}
	}
	return nil
}
