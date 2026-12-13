package schedules

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"
	"time"

	"berth/internal/domain/notifications"
	"berth/internal/pkg/validation"

	"github.com/tech-arch1tect/berth-agent/composeoptions"
)

const (
	maxJobNameLength         = 100
	maxJobTargets            = 200
	maxTargetSteps           = 50
	maxStepServices          = 100
	maxSettleSeconds         = 600
	minTimeoutSeconds        = 10
	maxTimeoutSeconds        = 3600
	maxCommandArguments      = 256
	maxCommandTimeoutSeconds = 86400
	maxJobDestinations       = 20
	upcomingRunCount         = 3
)

var serviceNamePattern = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._-]*$`)

var composeOperations = []string{"up", "down", "start", "stop", "restart", "pull"}

var (
	ErrJobNotFound          = errors.New("scheduled job not found")
	ErrJobNotPermitted      = errors.New("every target needs schedules.manage and stacks.read on its stack, plus stacks.manage for pull, up, compose and command steps and backups.manage for backup steps")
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
	ErrJobTargetsRequired   = errors.New("add at least one target")
	ErrJobTooManyTargets    = errors.New("a job can have at most 200 targets")
	ErrNotifyOnInvalid      = errors.New("notify_on must be failures or every_run")
	ErrTooManyDestinations  = errors.New("a job can notify at most 20 destinations")
	ErrDuplicateDestination = errors.New("each notification destination can appear only once")
	ErrDestinationMissing   = errors.New("a chosen notification destination does not exist")
)

type TargetError struct {
	Target  int
	Step    int
	Problem string
}

func (e *TargetError) Error() string {
	if e.Step < 0 {
		return fmt.Sprintf("target %d: %s", e.Target+1, e.Problem)
	}
	return fmt.Sprintf("target %d, step %d: %s", e.Target+1, e.Step+1, e.Problem)
}

type StepRequest struct {
	Type            string   `json:"type"`
	Operation       string   `json:"operation,omitempty"`
	Services        []string `json:"services,omitempty"`
	Arguments       []string `json:"arguments,omitempty"`
	TimeoutSeconds  int      `json:"timeout_seconds,omitempty"`
	SettleSeconds   int      `json:"settle_seconds,omitempty"`
	RunAfterFailure bool     `json:"run_after_failure"`
}

type TargetRequest struct {
	ServerID          uint          `json:"server_id"`
	StackName         string        `json:"stack_name"`
	ContinueOnFailure bool          `json:"continue_on_failure"`
	Steps             []StepRequest `json:"steps"`
}

type JobRequest struct {
	Name           string          `json:"name"`
	Targets        []TargetRequest `json:"targets"`
	CronExpression string          `json:"cron_expression"`
	Timezone       string          `json:"timezone"`
	WindowEnd      string          `json:"window_end"`
	NotifyOn       string          `json:"notify_on"`
	DestinationIDs []uint          `json:"destination_ids"`
}

func (r *JobRequest) Validate() error {
	switch {
	case r.Name == "":
		return ErrJobNameRequired
	case len(r.Name) > maxJobNameLength:
		return ErrJobNameTooLong
	case len(r.Targets) == 0:
		return ErrJobTargetsRequired
	case len(r.Targets) > maxJobTargets:
		return ErrJobTooManyTargets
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
	for position, target := range r.Targets {
		if err := target.validate(position); err != nil {
			return err
		}
	}
	_, err := newSchedule(r.CronExpression, r.Timezone, r.WindowEnd, time.Now())
	return err
}

func (t TargetRequest) validate(position int) error {
	if err := validation.ValidateStackName(t.StackName); err != nil {
		return &TargetError{Target: position, Step: -1, Problem: err.Error()}
	}
	switch {
	case len(t.Steps) == 0:
		return &TargetError{Target: position, Step: -1, Problem: "add at least one step"}
	case len(t.Steps) > maxTargetSteps:
		return &TargetError{Target: position, Step: -1, Problem: fmt.Sprintf("a target can have at most %d steps", maxTargetSteps)}
	}
	for step, request := range t.Steps {
		if problem := request.problem(); problem != "" {
			return &TargetError{Target: position, Step: step, Problem: problem}
		}
	}
	return nil
}

func (s StepRequest) problem() string {
	if s.Type != StepCompose && s.Operation != "" {
		return fmt.Sprintf("%s steps take no operation", s.Type)
	}
	if problem := servicesProblem(s.Services); problem != "" {
		return problem
	}
	switch s.Type {
	case StepPull, StepUp, StepBackup:
		if len(s.Services) > 0 || len(s.Arguments) > 0 || s.TimeoutSeconds != 0 || s.SettleSeconds != 0 {
			return fmt.Sprintf("%s steps take no services, options, timeout or settle time", s.Type)
		}
	case StepCompose:
		switch {
		case !slices.Contains(composeOperations, s.Operation):
			return "the operation must be up, down, start, stop, restart or pull"
		case s.TimeoutSeconds != 0 || s.SettleSeconds != 0:
			return "a compose step takes no timeout or settle time"
		case s.Operation == "down" && slices.ContainsFunc(s.Arguments, removesVolumes):
			return "a scheduled down cannot remove volumes"
		}
		if err := composeoptions.Validate(s.Operation, s.Arguments, math.MaxInt); err != nil {
			return fmt.Sprintf("the options are not allowed for docker compose %s: %v", s.Operation, err)
		}
	case StepWaitHealthy:
		switch {
		case len(s.Arguments) > 0:
			return "a health wait takes no command or options"
		case s.SettleSeconds < 0 || s.SettleSeconds > maxSettleSeconds:
			return fmt.Sprintf("the settle time must be between 0 and %d seconds", maxSettleSeconds)
		case s.TimeoutSeconds < minTimeoutSeconds || s.TimeoutSeconds > maxTimeoutSeconds:
			return fmt.Sprintf("the timeout must be between %d and %d seconds", minTimeoutSeconds, maxTimeoutSeconds)
		}
	case StepCommand:
		switch {
		case len(s.Services) != 1:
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
		return "the type must be pull, up, compose, backup, command or wait_healthy"
	}
	return ""
}

func servicesProblem(services []string) string {
	if len(services) > maxStepServices {
		return fmt.Sprintf("a step can name at most %d services", maxStepServices)
	}
	for i, service := range services {
		if !serviceNamePattern.MatchString(service) {
			return fmt.Sprintf("%q is not a valid service name", service)
		}
		if slices.Contains(services[:i], service) {
			return "each service can appear only once"
		}
	}
	return ""
}

func removesVolumes(argument string) bool {
	return argument == "-v" || argument == "--volumes" || strings.HasPrefix(argument, "--volumes=")
}

type UserRef struct {
	ID       uint   `json:"id"`
	Username string `json:"username"`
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
	Operation       string   `json:"operation"`
	Services        []string `json:"services"`
	Arguments       []string `json:"arguments"`
	TimeoutSeconds  int      `json:"timeout_seconds"`
	SettleSeconds   int      `json:"settle_seconds"`
	RunAfterFailure bool     `json:"run_after_failure"`
}

type JobTargetInfo struct {
	ServerID          uint          `json:"server_id"`
	ServerName        string        `json:"server_name"`
	ServerDeleted     bool          `json:"server_deleted"`
	StackName         string        `json:"stack_name"`
	ContinueOnFailure bool          `json:"continue_on_failure"`
	Steps             []JobStepInfo `json:"steps"`
}

type JobInfo struct {
	ID             uint                              `json:"id"`
	Name           string                            `json:"name"`
	Targets        []JobTargetInfo                   `json:"targets"`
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
	Operation       string     `json:"operation"`
	Services        []string   `json:"services"`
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
	StackName  string           `json:"stack_name"`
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
