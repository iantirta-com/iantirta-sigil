
MODULE = __name__.split('.')[2]  # web_iantirta

# Where the home's Numbers, Today, Pinned and Recent rows go. "side": a panel beside the apps on wide screens
# (above the apps on narrower ones). Company default here, per-user override on res.users.settings.
SECTION_POSITIONS = [('above', "Above"), ('below', "Below"), ('side', "Side"), ('hidden', "Hidden")]
PANEL_SIDES = [('left', "Left"), ('right', "Right")]
# Two or three sections above (or below) the apps: one row each, or side by side in one row (a column each).
ARRANGEMENTS = [('rows', "Rows"), ('columns', "Side by side")]

NUMBERS_MAX = 6  # cards a user can pick
