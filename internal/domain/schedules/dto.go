package schedules

import (
	"errors"
	"time"

	"berth/internal/pkg/validation"
)

const (
	maxJobNameLength  = 100
	maxJobServers     = 200
	maxSettleSeconds  = 600
	minTimeoutSeconds = 10
	maxTimeoutSeconds = 3600
	upcomingRunCount  = 3
)

var (
	ErrJobNotFound        = errors.New("scheduled job not found")
	ErrJobNotPermitted    = errors.New("every chosen server needs schedules.manage, stacks.manage and stacks.read on the stack")
	ErrJobNotEditable     = errors.New("only the job's owner or an administrator can change or delete it")
	ErrJobNotOperable     = errors.New("only someone who could create this job can run or resume it")
	ErrJobRunInProgress   = errors.New("the job has a run in progress")
	ErrRunNotFound        = errors.New("run not found")
	ErrJobNameRequired    = errors.New("name is required")
	ErrJobNameTooLong     = errors.New("name must be at most 100 characters")
	ErrJobServersRequired = errors.New("choose at least one server")
	ErrJobTooManyServers  = errors.New("a job can update at most 200 servers")
	ErrJobDuplicateServer = errors.New("each server can appear only once")
	ErrJobSettleSeconds   = errors.New("settle_seconds must be between 0 and 600")
	ErrJobTimeoutSeconds  = errors.New("timeout_seconds must be between 10 and 3600")
)

type JobRequest struct {
	Name           string `json:"name"`
	StackName      string `json:"stack_name"`
	ServerIDs      []uint `json:"server_ids"`
	CronExpression string `json:"cron_expression"`
	Timezone       string `json:"timezone"`
	WindowEnd      string `json:"window_end"`
	SettleSeconds  int    `json:"settle_seconds"`
	TimeoutSeconds int    `json:"timeout_seconds"`
}

func (r *JobRequest) Validate() error {
	switch {
	case r.Name == "":
		return ErrJobNameRequired
	case len(r.Name) > maxJobNameLength:
		return ErrJobNameTooLong
	case len(r.ServerIDs) == 0:
		return ErrJobServersRequired
	case len(r.ServerIDs) > maxJobServers:
		return ErrJobTooManyServers
	case r.SettleSeconds < 0 || r.SettleSeconds > maxSettleSeconds:
		return ErrJobSettleSeconds
	case r.TimeoutSeconds < minTimeoutSeconds || r.TimeoutSeconds > maxTimeoutSeconds:
		return ErrJobTimeoutSeconds
	}
	if err := validation.ValidateStackName(r.StackName); err != nil {
		return err
	}
	seen := make(map[uint]bool, len(r.ServerIDs))
	for _, id := range r.ServerIDs {
		if seen[id] {
			return ErrJobDuplicateServer
		}
		seen[id] = true
	}
	_, err := newSchedule(r.CronExpression, r.Timezone, r.WindowEnd, time.Now())
	return err
}

type UserRef struct {
	ID       uint   `json:"id"`
	Username string `json:"username"`
}

type JobServerInfo struct {
	ServerID   uint   `json:"server_id"`
	ServerName string `json:"server_name"`
}

type JobRunSummary struct {
	ID           uint       `json:"id"`
	ScheduledFor time.Time  `json:"scheduled_for"`
	StartedAt    time.Time  `json:"started_at"`
	FinishedAt   *time.Time `json:"finished_at"`
	Outcome      string     `json:"outcome"`
	Reason       string     `json:"reason"`
	TriggeredBy  *UserRef   `json:"triggered_by"`
}

type JobInfo struct {
	ID             uint            `json:"id"`
	Name           string          `json:"name"`
	StackName      string          `json:"stack_name"`
	Servers        []JobServerInfo `json:"servers"`
	CronExpression string          `json:"cron_expression"`
	Timezone       string          `json:"timezone"`
	WindowEnd      string          `json:"window_end"`
	SettleSeconds  int             `json:"settle_seconds"`
	TimeoutSeconds int             `json:"timeout_seconds"`
	Owner          UserRef         `json:"owner"`
	PausedAt       *time.Time      `json:"paused_at"`
	PausedBy       *UserRef        `json:"paused_by"`
	NextRuns       []time.Time     `json:"next_runs"`
	LastRun        *JobRunSummary  `json:"last_run"`
	CanEdit        bool            `json:"can_edit"`
	CanOperate     bool            `json:"can_operate"`
	CreatedAt      time.Time       `json:"created_at"`
	UpdatedAt      time.Time       `json:"updated_at"`
}

type JobDetail struct {
	JobInfo
	RecentRuns []JobRunSummary `json:"recent_runs"`
}

type JobRunTargetInfo struct {
	ServerID           uint   `json:"server_id"`
	ServerName         string `json:"server_name"`
	Position           int    `json:"position"`
	State              string `json:"state"`
	Reason             string `json:"reason"`
	PullOperationLogID *uint  `json:"pull_operation_log_id"`
	UpOperationLogID   *uint  `json:"up_operation_log_id"`
}

type JobRunDetail struct {
	JobRunSummary
	Targets []JobRunTargetInfo `json:"targets"`
}

type NextRunsData struct {
	NextRuns []time.Time `json:"next_runs"`
}

type DeleteResponse struct {
	Message string `json:"message"`
}
