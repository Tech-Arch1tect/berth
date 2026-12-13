package notifications

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"berth/internal/pkg/crypto"

	"go.uber.org/zap"
	"gorm.io/gorm"
)

const deliveryTimeout = 10 * time.Second

type mailer interface {
	SendTemplate(templateName string, to []string, subject string, data map[string]any) error
}

type DetachFunc func(tx *gorm.DB, destinationID uint) error

type Service struct {
	db       *gorm.DB
	crypto   *crypto.Crypto
	mail     mailer
	client   *http.Client
	logger   *zap.Logger
	onDelete []DetachFunc
}

func NewService(db *gorm.DB, crypto *crypto.Crypto, mail mailer, logger *zap.Logger) *Service {
	return &Service{
		db:     db,
		crypto: crypto,
		mail:   mail,
		logger: logger,
		client: &http.Client{
			Timeout: deliveryTimeout,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}
}

func (s *Service) OnDelete(detach DetachFunc) {
	s.onDelete = append(s.onDelete, detach)
}

func (s *Service) List(ctx context.Context) ([]DestinationInfo, error) {
	var destinations []Destination
	if err := s.db.WithContext(ctx).Order("name, id").Find(&destinations).Error; err != nil {
		return nil, fmt.Errorf("failed to list notification destinations: %w", err)
	}
	infos := make([]DestinationInfo, 0, len(destinations))
	for _, destination := range destinations {
		infos = append(infos, describe(destination))
	}
	return infos, nil
}

func (s *Service) Options(ctx context.Context) ([]DestinationOption, error) {
	var destinations []Destination
	if err := s.db.WithContext(ctx).Select("id", "name", "kind").Order("name, id").Find(&destinations).Error; err != nil {
		return nil, fmt.Errorf("failed to list notification destinations: %w", err)
	}
	options := make([]DestinationOption, 0, len(destinations))
	for _, destination := range destinations {
		options = append(options, DestinationOption{ID: destination.ID, Name: destination.Name, Kind: destination.Kind})
	}
	return options, nil
}

func (s *Service) Names(ctx context.Context, ids []uint) (map[uint]DestinationOption, error) {
	options := make(map[uint]DestinationOption, len(ids))
	if len(ids) == 0 {
		return options, nil
	}
	var destinations []Destination
	if err := s.db.WithContext(ctx).Select("id", "name", "kind").Where("id IN ?", ids).Find(&destinations).Error; err != nil {
		return nil, fmt.Errorf("failed to read notification destinations: %w", err)
	}
	for _, destination := range destinations {
		options[destination.ID] = DestinationOption{ID: destination.ID, Name: destination.Name, Kind: destination.Kind}
	}
	return options, nil
}

func (s *Service) Create(ctx context.Context, req DestinationRequest, createdBy uint) (*DestinationInfo, error) {
	destination := Destination{Name: req.Name, Kind: req.Kind, EmailAddresses: req.EmailAddresses, CreatedByUserID: createdBy}
	if err := s.setWebhookURL(&destination, req.WebhookURL); err != nil {
		return nil, err
	}
	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := nameFree(tx, req.Name, 0); err != nil {
			return err
		}
		return tx.Create(&destination).Error
	})
	if err != nil {
		return nil, err
	}
	info := describe(destination)
	return &info, nil
}

func (s *Service) Update(ctx context.Context, id uint, req DestinationRequest) (*DestinationInfo, error) {
	var destination Destination
	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.First(&destination, id).Error; err != nil {
			return notFound(err)
		}
		if destination.Kind != req.Kind {
			return ErrKindChanged
		}
		if err := nameFree(tx, req.Name, id); err != nil {
			return err
		}
		destination.Name = req.Name
		destination.EmailAddresses = req.EmailAddresses
		if req.WebhookURL != "" {
			if err := s.setWebhookURL(&destination, req.WebhookURL); err != nil {
				return err
			}
		}
		return tx.Save(&destination).Error
	})
	if err != nil {
		return nil, err
	}
	info := describe(destination)
	return &info, nil
}

func (s *Service) Delete(ctx context.Context, id uint) (*Destination, error) {
	var destination Destination
	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.First(&destination, id).Error; err != nil {
			return notFound(err)
		}
		for _, detach := range s.onDelete {
			if err := detach(tx, id); err != nil {
				return err
			}
		}
		return tx.Delete(&destination).Error
	})
	if err != nil {
		return nil, err
	}
	return &destination, nil
}

func (s *Service) Exist(ctx context.Context, ids []uint) (bool, error) {
	if len(ids) == 0 {
		return true, nil
	}
	var count int64
	if err := s.db.WithContext(ctx).Model(&Destination{}).Where("id IN ?", ids).Count(&count).Error; err != nil {
		return false, fmt.Errorf("failed to read notification destinations: %w", err)
	}
	return int(count) == len(ids), nil
}

func (s *Service) Test(ctx context.Context, id uint, username string) (*Destination, Delivery, error) {
	var destination Destination
	if err := s.db.WithContext(ctx).First(&destination, id).Error; err != nil {
		return nil, Delivery{}, notFound(err)
	}
	message := Message{Event: EventTest, Reason: "test notification sent by " + username}
	return &destination, s.send(ctx, destination, "Berth: test notification", message), nil
}

func (s *Service) Deliver(ctx context.Context, ids []uint, subject string, message Message) []Delivery {
	if len(ids) == 0 {
		return nil
	}
	var destinations []Destination
	if err := s.db.WithContext(ctx).Where("id IN ?", ids).Find(&destinations).Error; err != nil {
		s.logger.Error("failed to read notification destinations", zap.Error(err))
		return nil
	}
	slices.SortFunc(destinations, func(a, b Destination) int { return int(a.ID) - int(b.ID) })
	deliveries := make([]Delivery, 0, len(destinations))
	for _, destination := range destinations {
		deliveries = append(deliveries, s.send(ctx, destination, subject, message))
	}
	return deliveries
}

func (s *Service) setWebhookURL(destination *Destination, webhookURL string) error {
	if webhookURL == "" {
		return nil
	}
	encrypted, err := s.crypto.Encrypt(webhookURL)
	if err != nil {
		return fmt.Errorf("failed to encrypt the webhook URL: %w", err)
	}
	destination.WebhookURL = encrypted
	return nil
}

func nameFree(tx *gorm.DB, name string, exceptID uint) error {
	var count int64
	if err := tx.Model(&Destination{}).Where("name = ? AND id <> ?", name, exceptID).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return ErrNameTaken
	}
	return nil
}

func notFound(err error) error {
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return ErrDestinationNotFound
	}
	return err
}

func describe(destination Destination) DestinationInfo {
	addresses := destination.EmailAddresses
	if addresses == nil {
		addresses = []string{}
	}
	return DestinationInfo{
		ID:             destination.ID,
		Name:           destination.Name,
		Kind:           destination.Kind,
		EmailAddresses: addresses,
		CreatedAt:      destination.CreatedAt,
		UpdatedAt:      destination.UpdatedAt,
	}
}
