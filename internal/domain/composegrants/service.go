package composegrants

import (
	"berth/internal/domain/server"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"

	"go.uber.org/zap"
)

type agentClient interface {
	MakeRequest(ctx context.Context, server *server.Server, method, endpoint string, payload any) (*http.Response, error)
}

type serverProvider interface {
	GetServer(id uint) (*server.Server, error)
}

type Service struct {
	agentSvc  agentClient
	serverSvc serverProvider
	logger    *zap.Logger
}

func NewService(agentSvc agentClient, serverSvc serverProvider, logger *zap.Logger) *Service {
	return &Service{agentSvc: agentSvc, serverSvc: serverSvc, logger: logger}
}

func (s *Service) Get(ctx context.Context, serverID uint, stackname string) (Status, error) {
	var status Status
	err := s.call(ctx, serverID, http.MethodGet, stackEndpoint(stackname), nil, &status)
	return status, err
}

func (s *Service) Set(ctx context.Context, serverID uint, stackname string, grants Grants) (Status, error) {
	var status Status
	err := s.call(ctx, serverID, http.MethodPut, stackEndpoint(stackname), grants, &status)
	return status, err
}

func (s *Service) Overview(ctx context.Context, serverID uint, allowStack func(string) bool) (ServerOverview, error) {
	var overview ServerOverview
	if err := s.call(ctx, serverID, http.MethodGet, "/compose-grants", nil, &overview); err != nil {
		return ServerOverview{}, err
	}
	visible := []StackStatus{}
	for _, stack := range overview.Stacks {
		if allowStack(stack.Name) {
			visible = append(visible, stack)
		}
	}
	overview.Stacks = visible
	return overview, nil
}

func stackEndpoint(stackname string) string {
	return fmt.Sprintf("/stacks/%s/compose-grants", url.PathEscape(stackname))
}

func (s *Service) call(ctx context.Context, serverID uint, method, path string, payload any, out any) error {
	srv, err := s.serverSvc.GetServer(serverID)
	if err != nil {
		return fmt.Errorf("failed to get server: %w", err)
	}
	if !srv.IsActive {
		return server.ErrServerInactive
	}
	resp, err := s.agentSvc.MakeRequest(ctx, srv, method, path, payload)
	if err != nil {
		return fmt.Errorf("failed to communicate with agent: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	switch resp.StatusCode {
	case http.StatusOK:
	case http.StatusNotFound:
		return ErrStackNotFound
	case http.StatusBadRequest, http.StatusUnprocessableEntity:
		var body struct {
			Error string `json:"error"`
		}
		_ = json.NewDecoder(resp.Body).Decode(&body)
		if body.Error == "" {
			body.Error = "the agent refused the request"
		}
		return &AgentRejectedError{Status: resp.StatusCode, Reason: body.Error}
	default:
		return fmt.Errorf("agent returned status %d", resp.StatusCode)
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return fmt.Errorf("failed to decode agent response: %w", err)
	}
	return nil
}
