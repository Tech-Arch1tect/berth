package notifications

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"

	"go.uber.org/zap"
)

const (
	emailTemplate        = "schedule_notification"
	maxWebhookReplyBytes = 64 << 10
)

func (s *Service) send(ctx context.Context, destination Destination, subject string, message Message) Delivery {
	delivery := Delivery{DestinationID: destination.ID, DestinationName: destination.Name, State: DeliverySent}
	var reason string
	switch destination.Kind {
	case KindEmail:
		reason = s.sendEmail(destination, subject, message)
	case KindWebhook:
		reason = s.sendWebhook(ctx, destination, message)
	default:
		reason = "unknown destination kind"
	}
	if reason != "" {
		delivery.State = DeliveryFailed
		delivery.Reason = reason
	}
	return delivery
}

func (s *Service) sendEmail(destination Destination, subject string, message Message) string {
	data := map[string]any{"Subject": subject, "Message": message}
	if err := s.mail.SendTemplate(emailTemplate, destination.EmailAddresses, subject, data); err != nil {
		s.logger.Warn("notification email failed", zap.Uint("destination_id", destination.ID), zap.Error(err))
		return "the email could not be sent"
	}
	return ""
}

func (s *Service) sendWebhook(ctx context.Context, destination Destination, message Message) string {
	target, err := s.crypto.Decrypt(destination.WebhookURL)
	if err != nil {
		s.logger.Error("failed to decrypt webhook URL", zap.Uint("destination_id", destination.ID), zap.Error(err))
		return "the webhook URL could not be read"
	}
	body, err := json.Marshal(message)
	if err != nil {
		return "the notification could not be encoded"
	}
	ctx, cancel := context.WithTimeout(ctx, deliveryTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, target, bytes.NewReader(body))
	if err != nil {
		return "the webhook URL could not be used"
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "Berth")
	resp, err := s.client.Do(req)
	if err != nil {
		return s.describeWebhookError(destination, req.URL.Host, err)
	}
	defer func() { _ = resp.Body.Close() }()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, maxWebhookReplyBytes))
	switch {
	case resp.StatusCode >= 200 && resp.StatusCode < 300:
		return ""
	case resp.StatusCode >= 300 && resp.StatusCode < 400:
		return fmt.Sprintf("the webhook answered with a redirect (status %d), which is not followed", resp.StatusCode)
	default:
		return fmt.Sprintf("the webhook answered with status %d", resp.StatusCode)
	}
}

func (s *Service) describeWebhookError(destination Destination, host string, err error) string {
	var urlErr *url.Error
	if errors.As(err, &urlErr) {
		err = urlErr.Err
	}
	s.logger.Warn("notification webhook failed", zap.Uint("destination_id", destination.ID), zap.String("host", host), zap.Error(err))
	if errors.Is(err, context.DeadlineExceeded) || (urlErr != nil && urlErr.Timeout()) {
		return "the webhook did not answer within 10 seconds"
	}
	return "the webhook could not be reached"
}
