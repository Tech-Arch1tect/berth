package security

import (
	"go/ast"
	"go/parser"
	"go/token"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func declaredEvents(t *testing.T) map[string]string {
	t.Helper()
	file, err := parser.ParseFile(token.NewFileSet(), "event_types.go", nil, 0)
	require.NoError(t, err)
	events := map[string]string{}
	ast.Inspect(file, func(node ast.Node) bool {
		spec, ok := node.(*ast.ValueSpec)
		if !ok || !strings.HasPrefix(spec.Names[0].Name, "Event") {
			return true
		}
		value, err := strconv.Unquote(spec.Values[0].(*ast.BasicLit).Value)
		require.NoError(t, err)
		events[spec.Names[0].Name] = value
		return true
	})
	require.NotEmpty(t, events)
	return events
}

func TestEveryEventHasACategory(t *testing.T) {
	for name, event := range declaredEvents(t) {
		assert.NotEqual(t, "unknown", GetEventCategory(event), name)
	}
}

func TestStartingAScheduleIsAStackEvent(t *testing.T) {
	assert.Equal(t, GetEventCategory(EventScheduledJobCreated), GetEventCategory(EventScheduledJobRunStarted))
}
