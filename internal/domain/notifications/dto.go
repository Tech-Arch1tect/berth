package notifications

import (
	"errors"
	"fmt"
	"net/mail"
	"net/url"
	"slices"
	"strings"
	"time"
)

const (
	maxNameLength       = 100
	maxEmailAddresses   = 10
	maxWebhookURLLength = 2048
)

var (
	ErrNameRequired        = errors.New("name is required")
	ErrNameTooLong         = errors.New("name must be at most 100 characters")
	ErrNameTaken           = errors.New("a destination with this name already exists")
	ErrKindInvalid         = errors.New("kind must be email or webhook")
	ErrKindChanged         = errors.New("the kind of a destination cannot be changed")
	ErrEmailRequired       = errors.New("enter at least one email address")
	ErrTooManyEmails       = errors.New("a destination can have at most 10 email addresses")
	ErrDuplicateEmail      = errors.New("each email address can appear only once")
	ErrEmailOnWebhook      = errors.New("a webhook destination takes no email addresses")
	ErrWebhookRequired     = errors.New("enter the webhook URL")
	ErrWebhookTooLong      = errors.New("the webhook URL must be at most 2048 characters")
	ErrWebhookInvalid      = errors.New("the webhook URL must be an http or https URL with a host")
	ErrWebhookOnEmail      = errors.New("an email destination takes no webhook URL")
	ErrDestinationNotFound = errors.New("notification destination not found")
)

const (
	EventRunFinished = "run_finished"
	EventJobPaused   = "job_paused"
	EventTest        = "test"
)

const (
	DeliverySent   = "sent"
	DeliveryFailed = "failed"
)

type DestinationRequest struct {
	Name           string   `json:"name"`
	Kind           string   `json:"kind"`
	EmailAddresses []string `json:"email_addresses"`
	WebhookURL     string   `json:"webhook_url"`
}

func (r *DestinationRequest) Validate() error {
	return r.validate(false)
}

func (r *DestinationRequest) ValidateForCreate() error {
	return r.validate(true)
}

func (r *DestinationRequest) validate(creating bool) error {
	r.Name = strings.TrimSpace(r.Name)
	r.WebhookURL = strings.TrimSpace(r.WebhookURL)
	switch {
	case r.Name == "":
		return ErrNameRequired
	case len(r.Name) > maxNameLength:
		return ErrNameTooLong
	}
	switch r.Kind {
	case KindEmail:
		return r.validateEmail()
	case KindWebhook:
		return r.validateWebhook(creating)
	default:
		return ErrKindInvalid
	}
}

func (r *DestinationRequest) validateEmail() error {
	switch {
	case r.WebhookURL != "":
		return ErrWebhookOnEmail
	case len(r.EmailAddresses) == 0:
		return ErrEmailRequired
	case len(r.EmailAddresses) > maxEmailAddresses:
		return ErrTooManyEmails
	}
	for i, address := range r.EmailAddresses {
		address = strings.TrimSpace(address)
		parsed, err := mail.ParseAddress(address)
		if err != nil || parsed.Address != address {
			return fmt.Errorf("%q is not a valid email address", address)
		}
		if slices.ContainsFunc(r.EmailAddresses[:i], func(earlier string) bool { return strings.EqualFold(earlier, address) }) {
			return ErrDuplicateEmail
		}
		r.EmailAddresses[i] = address
	}
	return nil
}

func (r *DestinationRequest) validateWebhook(creating bool) error {
	switch {
	case len(r.EmailAddresses) > 0:
		return ErrEmailOnWebhook
	case r.WebhookURL == "":
		if creating {
			return ErrWebhookRequired
		}
		return nil
	case len(r.WebhookURL) > maxWebhookURLLength:
		return ErrWebhookTooLong
	}
	parsed, err := url.Parse(r.WebhookURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Hostname() == "" {
		return ErrWebhookInvalid
	}
	return nil
}

type DestinationInfo struct {
	ID             uint      `json:"id"`
	Name           string    `json:"name"`
	Kind           string    `json:"kind"`
	EmailAddresses []string  `json:"email_addresses"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type DestinationOption struct {
	ID   uint   `json:"id"`
	Name string `json:"name"`
	Kind string `json:"kind"`
}

type Message struct {
	Event        string     `json:"event"`
	JobID        uint       `json:"job_id,omitempty"`
	JobName      string     `json:"job_name,omitempty"`
	StackName    string     `json:"stack_name,omitempty"`
	RunID        uint       `json:"run_id,omitempty"`
	Outcome      string     `json:"outcome,omitempty"`
	Reason       string     `json:"reason,omitempty"`
	Server       string     `json:"server,omitempty"`
	Step         string     `json:"step,omitempty"`
	ScheduledFor *time.Time `json:"scheduled_for,omitempty"`
	StartedAt    *time.Time `json:"started_at,omitempty"`
	FinishedAt   *time.Time `json:"finished_at,omitempty"`
	URL          string     `json:"url,omitempty"`
}

type Delivery struct {
	DestinationID   uint   `json:"destination_id"`
	DestinationName string `json:"destination_name"`
	State           string `json:"state"`
	Reason          string `json:"reason"`
}

type DeleteResponse struct {
	Message string `json:"message"`
}
