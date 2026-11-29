package operations

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestOperationLogFieldsEncodeEmptyListsAsEmptyArrays(t *testing.T) {
	for name, test := range map[string]struct {
		request           OperationRequest
		options, services string
	}{
		"terminal session": {OperationRequest{Command: "terminal", Options: []string{"web/web-1"}, Services: []string{}}, `["web/web-1"]`, `[]`},
		"whole stack up":   {OperationRequest{Command: "up"}, `[]`, `[]`},
		"chosen services":  {OperationRequest{Command: "restart", Options: []string{"--timeout", "5"}, Services: []string{"web", "db"}}, `["--timeout","5"]`, `["web","db"]`},
	} {
		fields := operationLogFields(test.request)
		options, err := json.Marshal(fields.Options)
		require.NoError(t, err)
		services, err := json.Marshal(fields.Services)
		require.NoError(t, err)
		require.Equal(t, test.options, string(options), name)
		require.Equal(t, test.services, string(services), name)
	}
}
