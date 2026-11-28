# Numbered Example

## Purpose

Demonstrates numbered requirement headings.

## Requirements

### 1. Configuration

The system SHALL accept `API_KEY` from environment configuration.

#### Scenario: Missing API key
- **WHEN** `API_KEY` is unset
- **THEN** the system SHALL disable the provider.

### 2.1) Data Mapping

The system SHALL normalize quotes to the canonical model.

#### Scenario: Valid response
- **WHEN** a valid payload arrives
- **THEN** the system SHALL return normalized data.

## Technical Design

Uses a dedicated adapter class.
