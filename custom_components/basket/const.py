"""Constants for Basket."""

DOMAIN = "basket"

STORAGE_KEY = "basket.data"
STORAGE_VERSION = 1
SAVE_DELAY = 1  # seconds

CONF_LIST_NAME = "list_name"
CONF_SIDEBAR = "sidebar"  # option: Basket as a page in the sidebar (default on)
CONF_TITLE = "title"  # option: its title in the sidebar (default: from Home Assistant's language)
PANEL_URL = "basket"  # the sidebar page is at /basket
DEFAULT_LIST_NAME = "Shopping"

# Deleted item ids are kept this long, so that a phone that was offline
# cannot bring a deleted item back by replaying an old change.
TOMBSTONE_DAYS = 30

# The card and the shop app files are served here.
FRONTEND_URL = "/basket_files"
