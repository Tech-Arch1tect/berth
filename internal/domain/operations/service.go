package operations

import (
	"berth/internal/domain/authz"
	"berth/internal/domain/backups"
	"berth/internal/domain/compose"
	"berth/internal/domain/files"
	"berth/internal/domain/registry"
	"berth/internal/domain/s3buckets"
	"berth/internal/domain/server"
	"berth/internal/pkg/agentpki"
	"berth/internal/pkg/agentsign"
	"bufio"
	"context"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"go.uber.org/zap"
	"gorm.io/gorm"
)

type opsServerProvider interface {
	GetActiveServerForUser(ctx context.Context, id uint, p authz.Principal) (*server.Server, error)
	GetServer(id uint) (*server.Server, error)
}

type opsAuthorizer interface {
	HasStackPermission(p authz.Principal, serverID uint, stackname, permission string) (bool, error)
}

type opsRegistryProvider interface {
	GetCredentialForStack(serverID uint, stackName, registryURL string) (*registry.RegistryCredential, error)
}

type opsFileReader interface {
	ReadFile(ctx context.Context, p authz.Principal, serverID uint, stackname, path string) (*files.FileContent, error)
}

type opsBucketResolver interface {
	RepositoryForServer(ctx context.Context, serverID uint, stackName string) (*s3buckets.S3Repository, error)
}

type opsSignerProvider interface {
	ClientSigner() (*agentsign.Signer, error)
	ResponseVerifier(target *server.Server) (*agentsign.ResponseVerifier, error)
}

type opsBackupStorage interface {
	ReserveBackupStorageRead(serverID uint) (func(), error)
}

type Service struct {
	serverSvc     opsServerProvider
	signers       opsSignerProvider
	authzSvc      opsAuthorizer
	auditSvc      *AuditService
	registrySvc   opsRegistryProvider
	filesSvc      opsFileReader
	bucketSvc     opsBucketResolver
	backupStorage opsBackupStorage
	logger        *zap.Logger
}

func (s *Service) SetSignerProvider(provider opsSignerProvider) {
	s.signers = provider
}

func (s *Service) SetBucketResolver(resolver opsBucketResolver) {
	s.bucketSvc = resolver
}

func (s *Service) SetBackupStorage(storage opsBackupStorage) {
	s.backupStorage = storage
}

func NewService(serverSvc opsServerProvider, authzSvc opsAuthorizer, auditSvc *AuditService, registrySvc opsRegistryProvider, filesSvc opsFileReader, logger *zap.Logger) *Service {
	return &Service{
		serverSvc:   serverSvc,
		authzSvc:    authzSvc,
		auditSvc:    auditSvc,
		registrySvc: registrySvc,
		filesSvc:    filesSvc,
		logger:      logger,
	}
}

func (s *Service) StartOperation(ctx context.Context, p authz.Principal, serverID uint, stackname string, req OperationRequest) (*OperationStartData, error) {
	s.logger.Debug("starting Docker operation",
		zap.Uint("user_id", p.UserID()),
		zap.Uint("server_id", serverID),
		zap.String("stack_name", stackname),
		zap.String("operation_command", req.Command),
	)

	if req.Command == "create-backup" || req.Command == "restore-backup" {
		if s.backupStorage == nil {
			return nil, server.ErrBackupStorageUnavailable
		}
		release, err := s.backupStorage.ReserveBackupStorageRead(serverID)
		if err != nil {
			return nil, err
		}
		defer release()
	}

	serverModel, err := s.serverSvc.GetActiveServerForUser(ctx, serverID, p)
	if err != nil {
		s.logger.Error("failed to get server for operation",
			zap.Error(err),
			zap.Uint("user_id", p.UserID()),
			zap.Uint("server_id", serverID),
		)
		return nil, fmt.Errorf("failed to get server: %w", err)
	}

	requiredPermission := permissionForCommand(req.Command)

	hasPermission, err := s.authzSvc.HasStackPermission(p, serverID, stackname, requiredPermission)
	if err != nil {
		s.logger.Error("failed to check operation permission",
			zap.Error(err),
			zap.Uint("user_id", p.UserID()),
			zap.Uint("server_id", serverID),
			zap.String("stack_name", stackname),
			zap.String("required_permission", requiredPermission),
		)
		return nil, fmt.Errorf("failed to check permissions: %w", err)
	}

	if !hasPermission {
		s.logger.Warn("operation permission denied",
			zap.Uint("user_id", p.UserID()),
			zap.Uint("server_id", serverID),
			zap.String("stack_name", stackname),
			zap.String("operation_command", req.Command),
			zap.String("required_permission", requiredPermission),
		)
		return nil, fmt.Errorf("insufficient permissions for operation '%s' on stack '%s' (requires %s)", req.Command, stackname, requiredPermission)
	}

	agentReq := agentOperationRequest{OperationRequest: req}
	if req.Command == "up" || req.Command == "pull" {
		credentials, err := s.fetchRegistryCredentials(ctx, p, serverID, stackname)
		if err != nil {
			s.logger.Warn("failed to fetch registry credentials, proceeding without them",
				zap.Error(err),
				zap.Uint("server_id", serverID),
				zap.String("stack_name", stackname),
			)
		} else if len(credentials) > 0 {
			agentReq.RegistryCredentials = credentials
			s.logger.Info("added registry credentials to operation",
				zap.Int("credential_count", len(credentials)),
				zap.String("stack_name", stackname),
			)
		}
	}

	if req.Command == "create-backup" || req.Command == "restore-backup" {
		if !serverModel.BackupsEnabled || serverModel.BackupPassword == "" {
			s.logger.Warn("backup operation refused: backups are not enabled for this server",
				zap.Uint("user_id", p.UserID()),
				zap.Uint("server_id", serverID),
				zap.String("stack_name", stackname),
				zap.String("operation_command", req.Command),
			)
			return nil, backups.ErrBackupsNotEnabled
		}
		agentReq.BackupPassword = serverModel.BackupPassword
		if s.bucketSvc != nil {
			repository, err := s.bucketSvc.RepositoryForServer(ctx, serverID, stackname)
			if err != nil {
				s.logger.Error("backup operation refused: the server's s3 bucket could not be resolved",
					zap.Uint("user_id", p.UserID()),
					zap.Uint("server_id", serverID),
					zap.String("stack_name", stackname),
					zap.String("operation_command", req.Command),
					zap.Error(err),
				)
				return nil, err
			}
			agentReq.S3Repository = repository
		}
	}

	endpoint := fmt.Sprintf("/api/stacks/%s/operations", url.PathEscape(stackname))

	reqBody, err := json.Marshal(agentReq)
	if err != nil {
		s.logger.Error("failed to marshal operation request",
			zap.Error(err),
			zap.String("operation_command", req.Command),
		)
		return nil, fmt.Errorf("failed to marshal request: %w", err)
	}

	s.logger.Debug("sending operation request to agent",
		zap.String("endpoint", endpoint),
		zap.String("server_name", serverModel.Name),
		zap.String("operation_command", req.Command),
	)

	agentResp, _, err := s.makeAgentRequest(ctx, serverModel, "POST", endpoint, reqBody)
	if err != nil {
		s.logger.Error("failed to communicate with agent for operation",
			zap.Error(err),
			zap.String("server_name", serverModel.Name),
			zap.String("endpoint", endpoint),
		)
		return nil, fmt.Errorf("failed to start operation on agent: %w", err)
	}
	defer func() { _ = agentResp.Body.Close() }()

	if agentResp.StatusCode != http.StatusOK {
		var errorResponse struct {
			Error string `json:"error"`
		}

		errorMsg := agentResp.Status
		if err := json.NewDecoder(agentResp.Body).Decode(&errorResponse); err == nil && errorResponse.Error != "" {
			errorMsg = errorResponse.Error
		}

		s.logger.Warn("agent returned error for operation",
			zap.Int("status_code", agentResp.StatusCode),
			zap.String("status", agentResp.Status),
			zap.String("error_message", errorMsg),
			zap.String("operation_command", req.Command),
			zap.String("stack_name", stackname),
		)
		return nil, fmt.Errorf("agent error: %s", errorMsg)
	}

	var response OperationStartData
	if err := json.NewDecoder(agentResp.Body).Decode(&response); err != nil {
		s.logger.Error("failed to decode operation response",
			zap.Error(err),
			zap.String("operation_command", req.Command),
		)
		return nil, fmt.Errorf("failed to decode agent response: %w", err)
	}

	s.logger.Info("Docker operation started successfully",
		zap.Uint("user_id", p.UserID()),
		zap.String("server_name", serverModel.Name),
		zap.String("stack_name", stackname),
		zap.String("operation_command", req.Command),
		zap.String("operation_id", response.OperationID),
	)

	return &response, nil
}

func (s *Service) RecordStartAndPersist(p authz.Principal, serverID uint, stackname string, operationID string, req OperationRequest, startTime time.Time, backupCtx *backupAuditContext) {
	operationLog, err := s.auditSvc.LogOperationStart(p.UserID(), serverID, stackname, operationID, req, startTime)
	if err != nil || operationLog == nil {
		s.logger.Error("failed to record operation start; output will not be persisted",
			zap.Error(err),
			zap.String("operation_id", operationID),
		)
		return
	}
	if err := s.auditSvc.LogBackupRequested(backupCtx); err != nil {
		s.logger.Error("failed to record requested backup operation security event",
			zap.String("operation_id", operationID),
			zap.String("command", req.Command),
		)
	}
	s.PersistOperation(p, serverID, stackname, operationID, operationLog.ID, backupCtx)
}

func (s *Service) PersistOperation(p authz.Principal, serverID uint, stackname string, operationID string, operationLogID uint, backupCtx *backupAuditContext) {
	go func() {
		writer := NewAuditWriter(s.auditSvc, operationLogID, backupCtx)
		if err := s.StreamOperationToWriter(context.Background(), p, serverID, stackname, operationID, writer); err != nil {
			s.logger.Warn("operation output persister stopped early",
				zap.Error(err),
				zap.String("operation_id", operationID),
				zap.String("stack_name", stackname),
			)
		}
	}()
}

func (s *Service) StreamOperationToWriter(ctx context.Context, p authz.Principal, serverID uint, stackname string, operationID string, writer io.Writer) error {
	s.logger.Debug("starting operation stream",
		zap.Uint("user_id", p.UserID()),
		zap.Uint("server_id", serverID),
		zap.String("stack_name", stackname),
		zap.String("operation_id", operationID),
	)

	serverModel, err := s.serverSvc.GetServer(serverID)
	if err != nil {
		s.logger.Error("failed to get server for operation stream",
			zap.Error(err),
			zap.Uint("server_id", serverID),
			zap.String("operation_id", operationID),
		)
		return fmt.Errorf("failed to get server: %w", err)
	}

	operationLog, err := s.auditSvc.FindOperationLogByOperationID(operationID)
	if err != nil || operationLog.ServerID != serverID || operationLog.StackName != stackname {
		return fmt.Errorf("operation '%s' not found for stack '%s' on server %d", operationID, stackname, serverID)
	}

	hasPermission, err := s.authzSvc.HasStackPermission(p, serverID, stackname, permissionForCommand(operationLog.Command))
	if err != nil {
		s.logger.Error("failed to check stream permission",
			zap.Error(err),
			zap.Uint("user_id", p.UserID()),
			zap.String("stack_name", stackname),
			zap.String("operation_id", operationID),
		)
		return fmt.Errorf("failed to check permissions: %w", err)
	}

	if !hasPermission {
		s.logger.Warn("stream permission denied",
			zap.Uint("user_id", p.UserID()),
			zap.Uint("server_id", serverID),
			zap.String("stack_name", stackname),
			zap.String("operation_id", operationID),
		)
		return fmt.Errorf("insufficient permissions to access stack '%s' on server %d", stackname, serverID)
	}

	endpoint := fmt.Sprintf("/api/operations/%s/stream", url.PathEscape(operationID))

	s.logger.Debug("connecting to operation stream",
		zap.String("endpoint", endpoint),
		zap.String("server_name", serverModel.Name),
		zap.String("operation_id", operationID),
	)

	agentResp, unframe, err := s.makeAgentRequest(ctx, serverModel, "GET", endpoint, nil)
	if err != nil {
		s.logger.Error("failed to connect to agent stream",
			zap.Error(err),
			zap.String("server_name", serverModel.Name),
			zap.String("operation_id", operationID),
		)
		return fmt.Errorf("failed to connect to agent stream: %w", err)
	}
	defer func() { _ = agentResp.Body.Close() }()

	if agentResp.StatusCode != http.StatusOK {
		s.logger.Warn("agent returned error for stream",
			zap.Int("status_code", agentResp.StatusCode),
			zap.String("status", agentResp.Status),
			zap.String("operation_id", operationID),
		)
		return fmt.Errorf("agent returned error: %s", agentResp.Status)
	}

	s.logger.Info("operation stream connected successfully",
		zap.Uint("user_id", p.UserID()),
		zap.String("server_name", serverModel.Name),
		zap.String("stack_name", stackname),
		zap.String("operation_id", operationID),
	)

	return s.relaySSEStream(ctx, agentResp.Body, writer, unframe)
}

const maxSSELineBytes = 1 << 20

func (s *Service) relaySSEStream(ctx context.Context, reader io.Reader, writer io.Writer, unframe *agentsign.FrameReader) error {
	s.logger.Debug("starting SSE stream relay")
	scanner := bufio.NewScanner(reader)
	scanner.Buffer(make([]byte, 0, 64*1024), maxSSELineBytes)
	lineCount := 0

	for {
		select {
		case <-ctx.Done():
			s.logger.Debug("SSE stream cancelled",
				zap.Int("lines_processed", lineCount),
			)
			return ctx.Err()
		default:
		}

		if !scanner.Scan() {
			if err := scanner.Err(); err != nil {
				s.logger.Error("error reading from SSE stream",
					zap.Error(err),
					zap.Int("lines_processed", lineCount),
				)
				return err
			}
			break
		}

		line := scanner.Text()
		lineCount++

		if strings.HasPrefix(line, "data: ") {
			payload, decodeErr := base64.StdEncoding.DecodeString(strings.TrimPrefix(line, "data: "))
			if decodeErr != nil {
				return fmt.Errorf("the agent sent an operation frame berth could not decode")
			}
			frame, unwrapErr := unframe.Unwrap(payload)
			if unwrapErr != nil {
				s.logger.Error("rejected an operation frame the agent did not authenticate")
				return unwrapErr
			}
			line = "data: " + string(frame)

			if _, err := writer.Write([]byte(line + "\n\n")); err != nil {
				s.logger.Error("failed to write to output stream",
					zap.Error(err),
					zap.Int("lines_processed", lineCount),
				)
				return fmt.Errorf("failed to write to output stream: %w", err)
			}

			if flusher, ok := writer.(http.Flusher); ok {
				flusher.Flush()
			}
		}

		select {
		case <-ctx.Done():
			s.logger.Debug("SSE stream cancelled during processing",
				zap.Int("lines_processed", lineCount),
			)
			return ctx.Err()
		default:
		}
	}

	s.logger.Debug("SSE stream completed",
		zap.Int("total_lines_processed", lineCount),
	)

	return nil
}

func (s *Service) makeAgentRequest(ctx context.Context, serverModel *server.Server, method, endpoint string, body []byte) (*http.Response, *agentsign.FrameReader, error) {
	var unframe *agentsign.FrameReader
	isStreamRequest := strings.Contains(endpoint, "/stream")

	s.logger.Debug("making agent request",
		zap.String("method", method),
		zap.String("endpoint", endpoint),
		zap.String("server_host", serverModel.Host),
		zap.Int("server_port", serverModel.Port),
		zap.Bool("is_stream", isStreamRequest),
	)

	var client *http.Client
	if isStreamRequest {
		client = &http.Client{}
	} else {
		client = &http.Client{
			Timeout: 30 * time.Second,
		}
	}

	if serverModel.SkipSSLVerification != nil && *serverModel.SkipSSLVerification {
		s.logger.Debug("SSL verification disabled for agent request",
			zap.String("server_host", serverModel.Host),
		)
		client.Transport = &http.Transport{
			TLSClientConfig: &tls.Config{
				InsecureSkipVerify: true,
			},
		}
	}

	agentURL := fmt.Sprintf("https://%s:%d%s", serverModel.Host, serverModel.Port, endpoint)

	var bodyReader io.Reader
	if body != nil {
		bodyReader = strings.NewReader(string(body))
	}

	req, err := http.NewRequestWithContext(ctx, method, agentURL, bodyReader)
	if err != nil {
		s.logger.Error("failed to create agent request",
			zap.Error(err),
			zap.String("method", method),
			zap.String("url", agentURL),
		)
		return nil, nil, fmt.Errorf("failed to create request: %w", err)
	}

	if serverModel.AccessToken != "" {
		req.Header.Set("Authorization", "Bearer "+serverModel.AccessToken)
	}

	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	if isStreamRequest {
		req.Header.Set("Accept", "text/event-stream")
		req.Header.Set("Cache-Control", "no-cache")
	}

	if s.signers == nil {
		return nil, nil, fmt.Errorf("berth cannot reach agents until its agent certificate authority is configured")
	}
	signer, err := s.signers.ClientSigner()
	if err != nil {
		return nil, nil, err
	}
	if err := signer.SignRequest(agentpki.AgentIdentity(serverModel.ID), req, body); err != nil {
		return nil, nil, err
	}

	resp, err := client.Do(req)
	if err == nil {
		verifier, verifyErr := s.signers.ResponseVerifier(serverModel)
		if verifyErr != nil {
			_ = resp.Body.Close()
			return nil, nil, verifyErr
		}
		peer, verifyErr := agentsign.VerifyResponse(verifier, signer, req.Header.Get(agentsign.HeaderNonce), resp, agentsign.MaxBufferedResponseBytes)
		if verifyErr != nil {
			_ = resp.Body.Close()
			return nil, nil, verifyErr
		}
		sessionKey, keyErr := signer.SessionKeyFor(peer, req.Header.Get(agentsign.HeaderNonce))
		if keyErr != nil {
			_ = resp.Body.Close()
			return nil, nil, keyErr
		}
		unframe = agentsign.NewFrameReader(sessionKey, agentsign.DirectionToBerth)
	}
	if err != nil {
		s.logger.Error("agent request failed",
			zap.Error(err),
			zap.String("method", method),
			zap.String("url", agentURL),
		)
		return nil, nil, err
	}

	s.logger.Debug("agent request completed",
		zap.String("method", method),
		zap.String("endpoint", endpoint),
		zap.Int("status_code", resp.StatusCode),
		zap.String("status", resp.Status),
	)

	return resp, unframe, nil
}

type operationLogSink interface {
	LogOperationMessage(operationLogID uint, messageType string, messageData string, timestamp time.Time, sequenceNumber int) error
	CompleteOperation(operationLogID uint, backupCtx *backupAuditContext, completion operationCompletion) error
}

type AuditWriter struct {
	sink           operationLogSink
	operationLogID uint
	backupCtx      *backupAuditContext
	sequenceNumber int
}

func NewAuditWriter(sink operationLogSink, operationLogID uint, backupCtx *backupAuditContext) *AuditWriter {
	return &AuditWriter{
		sink:           sink,
		operationLogID: operationLogID,
		backupCtx:      backupCtx,
		sequenceNumber: 0,
	}
}

func (w *AuditWriter) Write(p []byte) (n int, err error) {
	data := string(p)
	lines := strings.Split(data, "\n")

	for _, line := range lines {
		if strings.TrimSpace(line) == "" {
			continue
		}

		if len(line) > 6 && line[:6] == "data: " {
			jsonData := line[6:]

			var streamMsg StreamMessage
			if json.Unmarshal([]byte(jsonData), &streamMsg) == nil {
				w.sequenceNumber++

				if err := w.sink.LogOperationMessage(
					w.operationLogID,
					streamMsg.Type,
					streamMsg.Data,
					streamMsg.Timestamp,
					w.sequenceNumber,
				); err != nil {
					return 0, err
				}

				if streamMsg.Type == "complete" {
					if streamMsg.Success == nil {
						return 0, errors.New("operation completion frame omitted success")
					}
					exitCode := 0
					if streamMsg.ExitCode != nil {
						exitCode = *streamMsg.ExitCode
					}

					if err := w.sink.CompleteOperation(
						w.operationLogID,
						w.backupCtx,
						operationCompletion{
							Timestamp: streamMsg.Timestamp,
							Success:   *streamMsg.Success,
							ExitCode:  exitCode,
						},
					); err != nil {
						return 0, err
					}
				}
			}
		}
	}

	return len(p), nil
}

func (s *Service) fetchRegistryCredentials(ctx context.Context, p authz.Principal, serverID uint, stackname string) ([]RegistryCredential, error) {

	fileContent, err := s.filesSvc.ReadFile(ctx, p, serverID, stackname, "docker-compose.yml")
	if err != nil {

		fileContent, err = s.filesSvc.ReadFile(ctx, p, serverID, stackname, "docker-compose.yaml")
		if err != nil {
			return nil, fmt.Errorf("failed to read compose file: %w", err)
		}
	}

	registries, err := compose.ExtractRegistries(fileContent.Content)
	if err != nil {
		return nil, fmt.Errorf("failed to extract registries: %w", err)
	}

	if len(registries) == 0 {
		s.logger.Debug("no registries found in compose file",
			zap.String("stack_name", stackname),
		)
		return nil, nil
	}

	s.logger.Debug("extracted registries from compose file",
		zap.String("stack_name", stackname),
		zap.Strings("registries", registries),
	)

	var credentials []RegistryCredential
	for _, registry := range registries {
		normalizedRegistry := compose.NormalizeRegistryURL(registry)

		cred, err := s.registrySvc.GetCredentialForStack(serverID, stackname, normalizedRegistry)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				s.logger.Debug("no credential found for registry",
					zap.String("stack_name", stackname),
					zap.String("registry", normalizedRegistry),
				)
				continue
			}
			s.logger.Warn("failed to get credential for registry",
				zap.Error(err),
				zap.String("stack_name", stackname),
				zap.String("registry", normalizedRegistry),
			)
			continue
		}

		s.logger.Debug("found credential for registry",
			zap.String("stack_name", stackname),
			zap.String("registry", normalizedRegistry),
			zap.String("username", cred.Username),
		)

		credentials = append(credentials, RegistryCredential{
			Registry: cred.Registry,
			Username: cred.Username,
			Password: cred.Password,
		})
	}

	return credentials, nil
}
