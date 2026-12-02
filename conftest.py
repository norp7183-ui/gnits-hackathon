"""Protect the developer database throughout repository-wide pytest collection."""

import os

os.environ["DATA_STORE"] = "memory"
