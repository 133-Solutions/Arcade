# Where Cold Call's facts come from

Cold Call teaches, so what it says should be checkable. A working refrigeration technician or teacher
has not reviewed it yet; until one does, treat it as a learning game and not as course material.

## The faults and their patterns

| Fault | What changes | Source |
| --- | --- | --- |
| Refrigerant leak | Low pressures, high superheat, low subcooling, a cool condenser, bubbles if it is bad enough | [ACHR News: seven signs of low refrigerant](https://www.achrnews.com/articles/137329-seven-signs-of-low-refrigerant-in-a-system) |
| Blocked filter drier | Low pressures and high superheat like a leak, but normal to high subcooling; most of the refrigerant held in the receiver, and frost or a cold spot after the blockage | [ACHR News: restricted filter driers](https://www.achrnews.com/articles/145687-how-to-diagnose-partially-restricted-filter-driers), [ACHR News: checklists for finding the cause](https://www.achrnews.com/articles/152788-checklists-can-help-determine-what-is-causing-the-problem-in-a-refrigeration-system) |
| Dirty condenser | High head pressure and condenser split, normal superheat, normal to high subcooling | [ACHR News: the troubleshooting checklist](https://achrnews.com/articles/147224-creating-the-ultimate-refrigeration-troubleshooting-checklist) |
| Stopped evaporator fan | Low superheat, low pressures, normal subcooling; ice in front of the stopped fan | [ACHR News: a frosted coil is not an overcharge](https://www.achrnews.com/articles/142963-dont-confuse-a-frosted-evaporator-coil-with-refrigerant-overcharge), [Renergy: ice patterns](https://www.renergytech.com/articles/temperaturewise/walk-in-evaporator-coil/) |
| Worn door seal | More heat and damp coming in, with a loop that reads nearly healthy | [Danfoss: cold room fault diagnosis](https://www.danfoss.com/en/industries/food-and-beverage/dcs/cold-rooms/system-design-component-selection/application-vertical-market-sizing/troubleshooting-fault-diagnosis/) |

- **Frost:** a light, even frost on a cooler's coil that clears between runs is normal, and frost only where the refrigerant enters means a starved coil ([Renergy](https://www.renergytech.com/articles/temperaturewise/walk-in-evaporator-coil/)). Bubbles in the sight glass can mean a leak or a blockage before it ([Danfoss](https://www.danfoss.com/en/industries/food-and-beverage/dcs/cold-rooms/system-design-component-selection/application-vertical-market-sizing/troubleshooting-fault-diagnosis/)).
- **Pressures:** worked out from an R-134a chart, checked in the tests against readings printed in the articles above and [Parker Sporlan's card](https://www.parker.com/content/dam/Parker-com/Literature/Sporlan/Sporlan-pdf-files/Sporlan-pdf-Educational/Form-1-PT-Card.pdf).
- **Healthy cooler:** a coil about ten degrees colder than the box ([HVAC School](https://hvacrschool.com/td-refrigeration-evaporators/)).
- **The law:** who must be certified ([EPA](https://www.epa.gov/section608/section-608-technician-certification-requirements)), the ban on venting, and leak testing with nitrogen ([EPA test topics](https://www.epa.gov/section608/test-topics)).

## The electrical side

The circuit in `circuit.js` is the usual one for a walk-in cooler with an automatic pump-down: the clock
and thermostat feed the solenoid valve, and the pressure that follows switches the machine on. Real
coolers vary, so a wiring diagram always wins over this one.

| What the game says | Source |
| --- | --- |
| Thermostat opens the solenoid valve, pressure rises, the pressure control pulls in the contactor; and the same in reverse when the box is cold, with the fans in the box running throughout | [ACHR News: a refrigeration control system](https://www.achrnews.com/articles/110682-troubleshooting-a-refrigeration-control-system), [ACHR News: automatic pumpdown](https://www.achrnews.com/articles/87415-automatic-pumpdown-systems) |
| The defrost clock belongs in the solenoid's circuit, and stops the cooling a few times a day while the fans run | [HVAC School: walk-in cooler defrost](https://hvacrschool.com/walk-in-cooler-defrost/) |
| A stuck clock: mark the dial, wait, look again ([ACHR News](https://www.achrnews.com/articles/110983-refrigeration-defrost-control)); a clock that stops in defrost keeps the cooling off | [Contracting Business: defrost timers](https://www.contractingbusiness.com/service/article/20864198/troubleshooting-defrost-timers-unit-coolers) |
| Never file contactor contacts, and look for why it failed | [Contracting Business: when to condemn a contactor](https://www.contractingbusiness.com/archive/article/20861698/when-to-condemn-a-contractor) |
| A solenoid coil that has power but no magnet has failed; the screwdriver test | [ACHR News: liquid line solenoids](https://www.achrnews.com/articles/164153-troubleshooting-liquid-line-solenoids) |
| A bad start capacitor can get a good compressor thrown out; its top can blow out; change the relay with it; match the size | [ACHR News: a defective start capacitor](https://www.achrnews.com/articles/89037-troubleshooting-a-defective-start-capacitor), [ACHR News: why start capacitors fail](https://achrnews.com/articles/136836-troubleshooting-reasons-for-failing-start-capacitors) |
| A high-pressure safety may need a reset by hand, and must never be bypassed | [ACHR News: high-pressure switches](https://www.achrnews.com/articles/126288-ice-breaker-high-pressure-switches) |
| Switch off, lock and tag, test that it is dead, and discharge capacitors with a proper tool | [OSHA 1910.333](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.333), [ACHR News: working safely with circuits](https://www.achrnews.com/articles/113928-ice-breaker-working-safely-with-circuits) |

- **Checking the tester before and after:** OSHA requires this above 600 volts. The game teaches it as a habit for every repair, as electrical safety courses do.
- **The pointers on a pressure control** show how it is set, not the pressure ([ACHR News](https://www.achrnews.com/articles/90124-the-fundamentals-of-pressure-controls)).
- **Pumped-down pressure:** the switch-off point in `plant.js` is within the five to ten psig that ACHR News gives.

## What was worked out, not looked up

The exact temperatures in `plant.js` are examples chosen for this cooler to follow the patterns above.
Also from general trade knowledge rather than a source listed here: the oily stain at a leak, the
receiver being near empty with a leak, warm air entering at the top of a door, the paper test on a door
seal, and fitting a new drier whenever a system is opened. On the electrical side:
the red button popping out where you can see it, the condenser fan seizing as the cause of a tripped safety, the contactor's coil burning black, the
blue mark under the arrow on a stuck clock, and a failed capacitor bulging and leaking (often it is the top that blows out). A reviewer
should look at these first.
