function CTAP_pipeline_looper(Cfg,varargin)
  global ctapi_runs ctapi_raw ctapi_recipe;
  parser = inputParser();
  addParameter(parser,'overwrite',false,@islogical);
  addParameter(parser,'debug',false,@islogical);
  addParameter(parser,'parafor',false,@islogical);
  addParameter(parser,'trackfail',false,@islogical);
  parse(parser,varargin{:});
  opts = parser.Results;
  raw = ctapi_raw;
  if isfield(Cfg,'MC') && isa(Cfg.MC,'ctapi_deferred')
    if !isa(Cfg.pipe.runMeasurements,'ctapi_deferred')
      error('Design export cannot defer a runMeasurements selection replaced after acquisition. Use import.');
    endif
    Cfg = rmfield(Cfg,'MC');
    Cfg.pipe = rmfield(Cfg.pipe,'runMeasurements');
    if isfield(raw,'cfg') && isfield(raw.cfg,'MC')
      raw.cfg = rmfield(raw.cfg,'MC');
      raw.cfg.pipe = rmfield(raw.cfg.pipe,'runMeasurements');
    endif
  endif
  ctapi_runs{end+1} = ctapi_encode(struct('cfg',Cfg,'raw',raw,'options',opts,'recipe',ctapi_recipe));
endfunction
