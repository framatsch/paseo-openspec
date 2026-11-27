## ADDED Requirements

### Requirement: SSO Sign-in
The system MUST allow sign-in through the configured OIDC provider.

#### Scenario: Successful SSO
- **WHEN** the provider returns a valid token
- **THEN** a session is created

## MODIFIED Requirements

### Requirement: Session Timeout
The system SHALL end a session after 60 minutes of inactivity.

#### Scenario: Idle timeout
- **WHEN** 60 minutes pass without activity
- **THEN** the session is invalidated

## REMOVED Requirements

### Requirement: Password Rules
**Reason**: Superseded by SSO.

## RENAMED Requirements
- FROM: `### Requirement: Login`
- TO: `### Requirement: Sign-in`
