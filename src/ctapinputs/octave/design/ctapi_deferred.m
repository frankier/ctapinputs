classdef ctapi_deferred
  % Allow pass-through to adapters and reject measurement-row and case queries.
  methods
    function out = subsref(obj, index)
      field = '';
      if strcmp(index(1).type,'.'), field = ['.' index(1).subs]; endif
      unavailable(field);
    endfunction
    function out = subsasgn(varargin), unavailable(); endfunction
    function out = numel(varargin), unavailable(); endfunction
    function out = isempty(varargin), unavailable(); endfunction
    function out = size(varargin), unavailable(); endfunction
    function out = length(varargin), unavailable(); endfunction
    function out = isfield(varargin), unavailable(); endfunction
    function out = fieldnames(varargin), unavailable(); endfunction
    function out = isstruct(varargin), unavailable(); endfunction
    function out = logical(varargin), unavailable(); endfunction
    function out = eq(varargin), unavailable(); endfunction
    function out = isequal(varargin), unavailable(); endfunction
    function out = ne(varargin), unavailable(); endfunction
    function out = double(varargin), unavailable(); endfunction
    function out = char(varargin), unavailable(); endfunction
    function out = struct(varargin), unavailable(); endfunction
  endmethods
endclassdef

function unavailable(field)
  if nargin == 0, field = ''; endif
  global ctapi_missing_metadata;
  ctapi_missing_metadata = ['Design depends on measurement metadata (Cfg.MC or runMeasurements)' field '. Use import with the dataset available.'];
  error('ctapinputs:metadataRequired','%s',ctapi_missing_metadata);
endfunction
