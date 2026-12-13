# Changelog

All notable changes to this project are documented here, in the form of
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Integration skeleton: config flow (names the first list), storage of lists, items and the item memory, one
  to-do entity per list (add, tick, rename, delete and move from Home Assistant's to-do page, voice and
  automations), websocket commands `basket/lists`, `basket/subscribe`, `basket/item/add`, `basket/item/update`,
  `basket/item/tick`, `basket/item/delete`. Changes carry a time stamp and an optional item id made on the phone,
  so an offline queue can be replayed safely (last write wins per field, deleted items stay deleted).
- Tests with pytest-homeassistant-custom-component, ruff, `tests/run.sh` and CI.

### Changed

- Repository set up: README with the design, CLAUDE.md with requirements and plan.
