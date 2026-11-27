# Authentication

## Purpose
Users sign in with email and password.

## Requirements

### Requirement: Session Timeout
The system SHALL end a session after 30 minutes of inactivity.

Sessions are stored server-side.

#### Scenario: Idle timeout
- **GIVEN** a signed-in user
- **WHEN** 30 minutes pass without activity
- **THEN** the session is invalidated
- **AND** the user is redirected to sign-in

#### Scenario: Activity extends session
- **WHEN** the user makes a request
- **THEN** the timeout restarts

Example payload:

```md
### Requirement: not a real heading
```

### Requirement: Password Rules
Passwords should be long.

## Notes
Free text the parser does not interpret.
