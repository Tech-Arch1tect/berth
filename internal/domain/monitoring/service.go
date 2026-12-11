package monitoring

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"berth/internal/domain/imageupdates"
	"berth/internal/domain/schedules"
	"berth/internal/domain/user"
	"berth/internal/domain/vulnscan"

	"gorm.io/gorm"
)

const (
	tokenPrefix      = "brthmon_"
	tokenBytes       = 32
	displayedSecret  = 8
	bearerAuthScheme = "Bearer "
)

type jobStatusReader interface {
	Statuses(ctx context.Context) ([]schedules.JobStatus, error)
}

type updateCountReader interface {
	StackUpdateCounts(ctx context.Context) ([]imageupdates.StackUpdateCount, error)
}

type scanCountReader interface {
	LatestCompletedScanCounts(ctx context.Context) ([]vulnscan.StackSeverityCounts, error)
}

type Service struct {
	db        *gorm.DB
	enabled   bool
	collector *collector
	jobs      jobStatusReader
	updates   updateCountReader
	scans     scanCountReader
}

func NewService(db *gorm.DB, enabled bool, servers serverLister, stacks stackLister, jobs jobStatusReader, updates updateCountReader, scans scanCountReader) *Service {
	return &Service{
		db:        db,
		enabled:   enabled,
		collector: &collector{servers: servers, stacks: stacks},
		jobs:      jobs,
		updates:   updates,
		scans:     scans,
	}
}

func hashToken(value string) string {
	sum := sha256.Sum256([]byte(value))
	return base64.StdEncoding.EncodeToString(sum[:])
}

func (s *Service) Admits(ctx context.Context, authorization string) bool {
	if !s.enabled {
		return false
	}
	value, ok := strings.CutPrefix(authorization, bearerAuthScheme)
	if !ok || !strings.HasPrefix(value, tokenPrefix) {
		return false
	}
	var token Token
	if err := s.db.WithContext(ctx).Where("token_hash = ?", hashToken(value)).Limit(1).Find(&token).Error; err != nil || token.ID == 0 {
		return false
	}
	_ = s.db.WithContext(ctx).Model(&token).Update("last_used_at", time.Now()).Error
	return true
}

func (s *Service) Report(ctx context.Context) (*Report, error) {
	servers, err := s.collector.snapshot()
	if err != nil {
		return nil, fmt.Errorf("failed to list servers: %w", err)
	}
	jobs, err := s.jobs.Statuses(ctx)
	if err != nil {
		return nil, err
	}
	updates, err := s.updates.StackUpdateCounts(ctx)
	if err != nil {
		return nil, err
	}
	scans, err := s.scans.LatestCompletedScanCounts(ctx)
	if err != nil {
		return nil, err
	}
	return &Report{
		GeneratedAt:     time.Now(),
		Servers:         servers,
		ScheduledJobs:   jobs,
		ImageUpdates:    updates,
		Vulnerabilities: scans,
	}, nil
}

func (s *Service) List(ctx context.Context) (*TokenList, error) {
	var tokens []Token
	if err := s.db.WithContext(ctx).Order("created_at, id").Find(&tokens).Error; err != nil {
		return nil, fmt.Errorf("failed to read monitoring tokens: %w", err)
	}
	userIDs := make([]uint, 0, len(tokens))
	for _, token := range tokens {
		userIDs = append(userIDs, token.CreatedByUserID)
	}
	var users []user.User
	if len(userIDs) > 0 {
		if err := s.db.WithContext(ctx).Unscoped().Select("id", "username").Where("id IN ?", userIDs).Find(&users).Error; err != nil {
			return nil, fmt.Errorf("failed to read usernames: %w", err)
		}
	}
	usernames := make(map[uint]string, len(users))
	for _, u := range users {
		usernames[u.ID] = u.Username
	}
	list := &TokenList{Enabled: s.enabled, Tokens: make([]TokenInfo, 0, len(tokens))}
	for _, token := range tokens {
		list.Tokens = append(list.Tokens, describe(token, usernames[token.CreatedByUserID]))
	}
	return list, nil
}

func (s *Service) Create(ctx context.Context, name string, createdBy uint, createdByName string) (*CreatedToken, error) {
	if !s.enabled {
		return nil, ErrMonitoringOff
	}
	secret := make([]byte, tokenBytes)
	if _, err := rand.Read(secret); err != nil {
		return nil, fmt.Errorf("failed to generate a monitoring token: %w", err)
	}
	encoded := base64.RawURLEncoding.EncodeToString(secret)
	value := tokenPrefix + encoded
	token := Token{
		Name:            name,
		TokenPrefix:     tokenPrefix + encoded[:displayedSecret],
		TokenHash:       hashToken(value),
		CreatedByUserID: createdBy,
	}
	if err := s.db.WithContext(ctx).Create(&token).Error; err != nil {
		return nil, fmt.Errorf("failed to store the monitoring token: %w", err)
	}
	return &CreatedToken{Token: describe(token, createdByName), Value: value}, nil
}

func (s *Service) Revoke(ctx context.Context, id uint) (*Token, error) {
	var token Token
	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.First(&token, id).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrTokenNotFound
			}
			return err
		}
		return tx.Delete(&token).Error
	})
	if err != nil {
		return nil, err
	}
	return &token, nil
}

func describe(token Token, createdBy string) TokenInfo {
	return TokenInfo{
		ID:          token.ID,
		Name:        token.Name,
		TokenPrefix: token.TokenPrefix,
		CreatedAt:   token.CreatedAt,
		CreatedBy:   createdBy,
		LastUsedAt:  token.LastUsedAt,
	}
}
