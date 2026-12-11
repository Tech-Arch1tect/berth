package operations

import (
	"errors"

	"berth/internal/domain/s3buckets"
)

var (
	ErrOperationCommandRequired = errors.New("command is required")
	ErrOperationForbidden       = errors.New("insufficient permissions")
	ErrOperationIncomplete      = errors.New("operation did not report completion")
	ErrOperationFailed          = errors.New("operation failed")
)

type OperationRejectedError struct {
	Status int
	Reason string
}

func (e *OperationRejectedError) Error() string { return e.Reason }

type OperationRequest struct {
	Command        string   `json:"command"`
	Options        []string `json:"options"`
	Services       []string `json:"services"`
	TimeoutSeconds int      `json:"-"`
}

type agentOperationRequest struct {
	OperationRequest
	TimeoutSeconds      int                     `json:"timeout_seconds,omitempty"`
	RegistryCredentials []RegistryCredential    `json:"registry_credentials,omitempty"`
	BackupPassword      string                  `json:"backup_password,omitempty"`
	S3Repository        *s3buckets.S3Repository `json:"s3_repository,omitempty"`
}

func (r *OperationRequest) Validate() error {
	if r.Command == "" {
		return ErrOperationCommandRequired
	}
	return nil
}
