"""Tests get their own empty home folder: never the real key, data or photos."""
import os
import tempfile

os.environ["GARMIN_WRAPPED_HOME"] = tempfile.mkdtemp(prefix="garmin-wrapped-test-")
