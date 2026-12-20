package monitoring

import (
	"errors"
	"strings"
	"time"

	"berth/internal/domain/imageupdates"
	"berth/internal/domain/schedules"
	"berth/internal/domain/vulnscan"
)

const maxTokenNameLength = 100

var (
	ErrTokenNameRequired = errors.New("name is required")
	ErrTokenNameTooLong  = errors.New("name must be at most 100 characters")
	ErrTokenNotFound     = errors.New("monitoring token not found")
	ErrMonitoringOff     = errors.New("the monitoring endpoint is disabled by the server configuration")
)

type CreateTokenRequest struct {
	Name string `json:"name"`
}

func (r *CreateTokenRequest) Validate() error {
	r.Name = strings.TrimSpace(r.Name)
	switch {
	case r.Name == "":
		return ErrTokenNameRequired
	case len(r.Name) > maxTokenNameLength:
		return ErrTokenNameTooLong
	}
	return nil
}

type TokenInfo struct {
	ID          uint       `json:"id"`
	Name        string     `json:"name"`
	TokenPrefix string     `json:"token_prefix"`
	CreatedAt   time.Time  `json:"created_at"`
	CreatedBy   string     `json:"created_by"`
	LastUsedAt  *time.Time `json:"last_used_at"`
}

type TokenList struct {
	Enabled bool        `json:"enabled"`
	Tokens  []TokenInfo `json:"tokens"`
}

type RevokeResponse struct {
	Message string `json:"message"`
}

type CreatedToken struct {
	Token TokenInfo `json:"token"`
	Value string    `json:"value"`
}

const (
	ServerReachable   = "reachable"
	ServerUnreachable = "unreachable"
	ServerInactive    = "inactive"
)

type StackStatus struct {
	Name    string `json:"name"`
	Status  string `json:"status"`
	Healthy bool   `json:"healthy"`
}

type ServerStatus struct {
	Name   string        `json:"name"`
	State  string        `json:"state"`
	Stacks []StackStatus `json:"stacks"`
}

type ServerSection struct {
	CollectedAt time.Time      `json:"collected_at"`
	Servers     []ServerStatus `json:"servers"`
}

type Report struct {
	GeneratedAt     time.Time                       `json:"generated_at"`
	Servers         ServerSection                   `json:"servers"`
	ScheduledJobs   []schedules.JobStatus           `json:"scheduled_jobs"`
	ImageUpdates    []imageupdates.StackUpdateCount `json:"image_updates"`
	Vulnerabilities []vulnscan.StackSeverityCounts  `json:"vulnerabilities"`
}
