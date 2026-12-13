-- Silvermart weekly Manager playtime tracker
-- Install this Script in ServerScriptService in the Main Store experience.
-- Enable HTTP Requests and add a Roblox Secret named SILVERMART_GAME_API_KEY.
-- The same secret value must be configured in Cloudflare Workers as SILVERMART_GAME_API_KEY.
-- Only current Silvermart group members at rank 101+ are counted.
-- Main Store Place ID: 129013654859046

local Players = game:GetService("Players")
local HttpService = game:GetService("HttpService")
local GROUP_ID = 701042857
local MAIN_STORE_PLACE_ID = 129013654859046
local REPORT_URL = "https://silvermart-control-panel.mo-islam4995.workers.dev/api/game/playtime"
local REPORT_INTERVAL = 60

local function reportMinute(player)
    if player.Parent ~= Players then return end
    local ok, rank = pcall(function()
        return player:GetRankInGroupAsync(GROUP_ID)
    end)
    if not ok or rank < 101 then return end

    local secretOk, secret = pcall(function()
        return HttpService:GetSecret("SILVERMART_GAME_API_KEY"):AddPrefix("Bearer ")
    end)
    if not secretOk then
        warn("[Silvermart Quotas] Missing Roblox secret SILVERMART_GAME_API_KEY.")
        return
    end

    local payload = {
        userId = tostring(player.UserId),
        seconds = REPORT_INTERVAL,
        placeId = tostring(MAIN_STORE_PLACE_ID),
        eventId = game.JobId .. ":" .. tostring(player.UserId) .. ":" .. HttpService:GenerateGUID(false),
    }
    local success, response = pcall(function()
        return HttpService:RequestAsync({
            Url = REPORT_URL,
            Method = "POST",
            Headers = {
                ["Content-Type"] = "application/json",
                ["Authorization"] = secret,
            },
            Body = HttpService:JSONEncode(payload),
        })
    end)
    if not success or not response.Success then
        warn("[Silvermart Quotas] Playtime report failed for " .. player.Name)
    end
end

Players.PlayerAdded:Connect(function(player)
    task.spawn(function()
        while player.Parent == Players do
            task.wait(REPORT_INTERVAL)
            if player.Parent == Players then
                reportMinute(player)
            end
        end
    end)
end)

for _, player in ipairs(Players:GetPlayers()) do
    task.spawn(function()
        while player.Parent == Players do
            task.wait(REPORT_INTERVAL)
            if player.Parent == Players then
                reportMinute(player)
            end
        end
    end)
end

print("[Silvermart Quotas] Main Store playtime tracking enabled.")
