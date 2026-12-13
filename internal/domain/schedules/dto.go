package schedules

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"berth/internal/domain/notifications"
	"berth/internal/pkg/validation"
)

const (
	maxJobNameLength         = 100
	maxJobServers            = 200
	maxJobSteps              = 50
	maxSettleSeconds         = 600
	minTimeoutSeconds        = 10
	maxTimeoutSeconds        = 3600
	maxCommandArguments      = 256
	maxCommandTimeoutSeconds = 86400
	maxJobDestinations       = 20
	upcomingRunCount         = 3
)

var serviceNamePattern = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._-]*$`)

var (
	ErrJobNotFound          = errors.New("scheduled job not found")
	ErrJobNotPermitted      = errors.New("every chosen server needs schedules.manage and stacks.read on the stack, plus stacks.manage for pull, up and command steps and backups.manage for backup steps that run there")
	ErrJobNotEditable       = errors.New("only the job's owner or an administrator can change or delete it")
	ErrJobNotOperable       = errors.New("only someone who could create this job can run or resume it")
	ErrJobRunInProgress     = errors.New("the job has a run in progress")
	ErrRunNotFound          = errors.New("run not found")
	ErrStepNotFound         = errors.New("step not found")
	ErrStepHasNoOutput      = errors.New("this step has no output")
	ErrStepOutputRemoved    = errors.New("the output of this step is no longer kept")
	ErrStepOutputHidden     = errors.New("you need stacks.read on the stack on this server to see the output of a command")
	ErrRunPageInvalid       = errors.New("page must be at least 1 and per_page between 1 and 100")
	ErrJobNameRequired      = errors.New("name is required")
	ErrJobNameTooLong       = errors.New("name must be at most 100 characters")
	ErrJobServersRequired   = errors.New("choose at least one server")
	ErrJobTooManyServers    = errors.New("a job can update at most 200 servers")
	ErrJobDuplicateServer   = errors.New("each server can appear only once")
	ErrJobStepsRequired     = errors.New("add at least one step")
	ErrJobTooManySteps      = errors.New("a job can have at most 50 steps")
	ErrNotifyOnInvalid      = errors.New("notify_on must be failures or every_run")
	ErrTooManyDestinations  = errors.New("a job can notify at most 20 destinations")
	ErrDuplicateDestination = errors.New("each notification destination can appear only once")
	ErrDestinationMissing   = errors.New("a chosen notification destination does not exist")
)

type StepError struct {
	Position int
	Problem  string
}

func (e *StepError) Error() string {
	return fmt.Sprintf("step %d: %s", e.Position+1, e.Problem)
}

type StepRequest struct {
	Type            string   `json:"type"`
	Service         string   `json:"service,omitempty"`
	Arguments       []string `json:"arguments,omitempty"`
	TimeoutSeconds  int      `json:"timeout_seconds,omitempty"`
	SettleSeconds   int      `json:"settle_seconds,omitempty"`
	RunAfterFailure bool     `json:"run_after_failure"`
	ServerIDs       []uint   `json:"server_ids,omitempty"`
}

type JobRequest struct {
	Name           string        `json:"name"`
	StackName      string        `json:"stack_name"`
	ServerIDs      []uint        `json:"server_ids"`
	CronExpression string        `json:"cron_expression"`
	Timezone       string        `json:"timezone"`
	WindowEnd      string        `json:"window_end"`
	Steps          []StepRequest `json:"steps"`
	NotifyOn       string        `json:"notify_on"`
	DestinationIDs []uint        `json:"destination_ids"`
}

func DefaultSteps() []StepRequest {
	return []StepRequest{
		{Type: StepPull},
		{Type: StepUp},
		{Type: StepWaitHealthy, SettleSeconds: 10, TimeoutSeconds: 180},
	}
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
	case len(r.Steps) > maxJobSteps:
		return ErrJobTooManySteps
	case len(r.DestinationIDs) > maxJobDestinations:
		return ErrTooManyDestinations
	}
	switch r.NotifyOn {
	case "":
		r.NotifyOn = NotifyFailures
	case NotifyFailures, NotifyEveryRun:
	default:
		return ErrNotifyOnInvalid
	}
	for i, id := range r.DestinationIDs {
		if slices.Contains(r.DestinationIDs[:i], id) {
			return ErrDuplicateDestination
		}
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
	for position, step := range r.Steps {
		if problem := step.problem(r.ServerIDs); problem != "" {
			return &StepError{Position: position, Problem: problem}
		}
	}
	_, err := newSchedule(r.CronExpression, r.Timezone, r.WindowEnd, time.Now())
	return err
}

func (s StepRequest) problem(jobServerIDs []uint) string {
	for i, id := range s.ServerIDs {
		if !slices.Contains(jobServerIDs, id) {
			return "it lists a server that is not one of the job's servers"
		}
		if slices.Contains(s.ServerIDs[:i], id) {
			return "it lists a server more than once"
		}
	}
	usesCommand := s.Service != "" || len(s.Arguments) > 0
	switch s.Type {
	case StepPull, StepUp, StepBackup:
		if usesCommand || s.TimeoutSeconds != 0 || s.SettleSeconds != 0 {
			return fmt.Sprintf("a %s step takes no service, command, timeout or settle time", s.Type)
		}
	case StepWaitHealthy:
		switch {
		case usesCommand:
			return "a health wait takes no service or command"
		case s.SettleSeconds < 0 || s.SettleSeconds > maxSettleSeconds:
			return fmt.Sprintf("the settle time must be between 0 and %d seconds", maxSettleSeconds)
		case s.TimeoutSeconds < minTimeoutSeconds || s.TimeoutSeconds > maxTimeoutSeconds:
			return fmt.Sprintf("the timeout must be between %d and %d seconds", minTimeoutSeconds, maxTimeoutSeconds)
		}
	case StepCommand:
		switch {
		case !serviceNamePattern.MatchString(s.Service):
			return "choose the service the command runs in"
		case len(s.Arguments) == 0 || s.Arguments[0] == "":
			return "enter the command to run"
		case len(s.Arguments) > maxCommandArguments:
			return fmt.Sprintf("a command can have at most %d arguments", maxCommandArguments)
		case slices.ContainsFunc(s.Arguments, func(argument string) bool { return strings.ContainsRune(argument, 0) }):
			return "arguments cannot contain NUL characters"
		case s.SettleSeconds != 0:
			return "a command takes no settle time"
		case s.TimeoutSeconds < 1 || s.TimeoutSeconds > maxCommandTimeoutSeconds:
			return fmt.Sprintf("the timeout must be between 1 and %d seconds", maxCommandTimeoutSeconds)
		}
	default:
		return "the type must be pull, up, backup, command or wait_healthy"
	}
	return ""
}

type UserRef struct {
	ID       uint   `json:"id"`
	Username string `json:"username"`
}

type JobServerInfo struct {
	ServerID   uint   `json:"server_id"`
	ServerName string `json:"server_name"`
	Deleted    bool   `json:"deleted"`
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

type JobStepInfo struct {
	Type            string   `json:"type"`
	Service         string   `json:"service"`
	Arguments       []string `json:"arguments"`
	TimeoutSeconds  int      `json:"timeout_seconds"`
	SettleSeconds   int      `json:"settle_seconds"`
	RunAfterFailure bool     `json:"run_after_failure"`
	ServerIDs       []uint   `json:"server_ids"`
}

type JobInfo struct {
	ID             uint                              `json:"id"`
	Name           string                            `json:"name"`
	StackName      string                            `json:"stack_name"`
	Servers        []JobServerInfo                   `json:"servers"`
	Steps          []JobStepInfo                     `json:"steps"`
	CronExpression string                            `json:"cron_expression"`
	Timezone       string                            `json:"timezone"`
	WindowEnd      string                            `json:"window_end"`
	Owner          UserRef                           `json:"owner"`
	PausedAt       *time.Time                        `json:"paused_at"`
	PausedBy       *UserRef                          `json:"paused_by"`
	PausedReason   string                            `json:"paused_reason"`
	NextRuns       []time.Time                       `json:"next_runs"`
	LastRun        *JobRunSummary                    `json:"last_run"`
	NotifyOn       string                            `json:"notify_on"`
	Destinations   []notifications.DestinationOption `json:"destinations"`
	CanEdit        bool                              `json:"can_edit"`
	CanOperate     bool                              `json:"can_operate"`
	CreatedAt      time.Time                         `json:"created_at"`
	UpdatedAt      time.Time                         `json:"updated_at"`
}

type JobRunStepInfo struct {
	ID              uint       `json:"id"`
	Type            string     `json:"type"`
	Service         string     `json:"service"`
	Arguments       []string   `json:"arguments"`
	RunAfterFailure bool       `json:"run_after_failure"`
	State           string     `json:"state"`
	Reason          string     `json:"reason"`
	ExitCode        *int       `json:"exit_code"`
	OperationLogID  *uint      `json:"operation_log_id"`
	StartedAt       *time.Time `json:"started_at"`
	FinishedAt      *time.Time `json:"finished_at"`
}

type JobRunTargetInfo struct {
	ServerID   uint             `json:"server_id"`
	ServerName string           `json:"server_name"`
	Position   int              `json:"position"`
	State      string           `json:"state"`
	Reason     string           `json:"reason"`
	Steps      []JobRunStepInfo `json:"steps"`
}

type RunNotificationInfo struct {
	DestinationName string    `json:"destination_name"`
	State           string    `json:"state"`
	Reason          string    `json:"reason"`
	SentAt          time.Time `json:"sent_at"`
}

type JobRunDetail struct {
	JobRunSummary
	Targets       []JobRunTargetInfo    `json:"targets"`
	Notifications []RunNotificationInfo `json:"notifications"`
}

type RunListRequest struct {
	Page    int `query:"page"`
	PerPage int `query:"per_page"`
}

func (r *RunListRequest) Validate() error {
	if r.Page == 0 {
		r.Page = 1
	}
	if r.PerPage == 0 {
		r.PerPage = recentRunCount
	}
	if r.Page < 1 || r.PerPage < 1 || r.PerPage > 100 {
		return ErrRunPageInvalid
	}
	return nil
}

type NextRunsData struct {
	NextRuns []time.Time `json:"next_runs"`
}

type DeleteResponse struct {
	Message string `json:"message"`
}
