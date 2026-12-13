"""Constants for Basket."""

DOMAIN = "basket"

STORAGE_KEY = "basket.data"
STORAGE_VERSION = 1
SAVE_DELAY = 1  # seconds

CONF_LIST_NAME = "list_name"
DEFAULT_LIST_NAME = "Shopping"

# Deleted item ids are kept this long, so that a phone that was offline
# cannot bring a deleted item back by replaying an old change.
TOMBSTONE_DAYS = 30

# The card and the shop app files are served here.
FRONTEND_URL = "/basket_files"
