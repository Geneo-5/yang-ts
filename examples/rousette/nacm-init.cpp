// Applies the demo's opinionated anonymous policy to the running datastore.
// Runs at container startup after `sysrepoctl -i` registers the oven module —
// modules live in shared memory populated by the install, and NACM lives in
// the running datastore, so it must be set before rousette starts (rousette
// validates the policy in its Nacm constructor and re-validates live).
// Pattern mirrors rousette's own tests/restconf_utils.cpp setupRealNacm.
#include <iostream>
#include <string>
#include <sysrepo-cpp/Connection.hpp>
#include <sysrepo-cpp/Session.hpp>

namespace {

void setRule(sysrepo::Session& session, const std::string& ruleName,
             const std::string& moduleName, const std::string& targetLeaf,
             const std::string& target, const std::string& access,
             const std::string& action)
{
    auto base = "/ietf-netconf-acm:nacm/rule-list[name='anonymous']/rule[name='"
        + ruleName + "']";
    session.setItem(base + "/module-name", moduleName);
    if (!targetLeaf.empty()) {
        session.setItem(base + "/" + targetLeaf, target);
    }
    session.setItem(base + "/access-operations", access);
    session.setItem(base + "/action", action);
}

}  // namespace

int main()
{
    sysrepo::Connection conn;
    auto session = conn.sessionStart(sysrepo::Datastore::Running);
    session.switchDatastore(sysrepo::Datastore::Running);

    session.setItem("/ietf-netconf-acm:nacm/read-default", "deny");
    session.setItem("/ietf-netconf-acm:nacm/write-default", "deny");
    session.setItem("/ietf-netconf-acm:nacm/exec-default", "deny");
    session.setItem("/ietf-netconf-acm:nacm/enable-external-groups", "false");
    session.setItem(
        "/ietf-netconf-acm:nacm/groups/group[name='yangnobody']/user-name[.='yangnobody']",
        "");
    session.setItem("/ietf-netconf-acm:nacm/rule-list[name='anonymous']/group[.='yangnobody']", "");

    setRule(session, "oven-read", "oven", "path", "/oven:oven", "read", "permit");
    setRule(session, "oven-state-read", "oven", "path", "/oven:oven-state", "read", "permit");
    setRule(session, "schema-read", "ietf-yang-library", "path",
            "/ietf-yang-library:yang-library/module-set[name='complete']/module/location",
            "read", "permit");
    setRule(session, "oven-ready-notify", "oven", "notification-name", "oven-ready", "read", "permit");
    setRule(session, "deny-all", "*", "", "", "*", "deny");

    session.applyChanges();
    std::cout << "NACM policy applied\n";
    return 0;
}
