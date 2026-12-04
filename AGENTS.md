# CTAP inputs

Use uv for dependency and environment management. Run uv run pytest, uv run ty check and uv run ruff check before committing. Keep uv.lock current. The Octave importer accepts trusted job scripts. The JSON resolver and Python executor must work without Octave. Preserve CTAP call order, configuration types and source-specific checkpoints.

Never commit the downloaded datasets. Use small synthetic metadata fixtures for CI. Use ~/.scratch for working trees and temporary Oct2Py exchange files. Do not copy recordings into temporary directories. The upstream compatibility profile comes from CTAP e3b391b and carries its license.
